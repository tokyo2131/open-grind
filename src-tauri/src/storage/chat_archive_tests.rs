use std::fs;

use super::chat_archive::{Archive, Change, TextRecord};
use super::sealed::SealingKey;
use crate::scratch_dir::ScratchDir;

fn text(conversation: &str, id: &str, value: &str, timestamp: u64) -> Change {
	Change::Save(TextRecord {
		conversation_id: conversation.into(),
		message_id: id.into(),
		text: value.into(),
		timestamp,
	})
}

#[test]
fn reopening_keeps_only_confirmed_latest_text_and_no_plaintext_on_disk() {
	let dir = ScratchDir::new();
	let key = SealingKey::generate();
	let file = dir.join("archive");
	let archive = Archive::new(&file, 42, &key);
	archive
		.apply([
			text("a", "1", "old value", 1),
			text("b", "1", "other chat", 2),
			text("a", "1", "private confirmed text", 3),
		])
		.unwrap();

	let sealed = fs::read(&file).unwrap();
	assert!(
		!String::from_utf8_lossy(&sealed).contains("private confirmed text")
	);
	let reopened = Archive::new(&file, 42, &key);
	let records = reopened.load().unwrap();
	assert_eq!(records.len(), 2);
	assert_eq!(records[0].text, "private confirmed text");
	assert_eq!(records[1].text, "other chat");
}

#[test]
fn the_same_file_is_unreadable_by_another_account_or_install() {
	let dir = ScratchDir::new();
	let key = SealingKey::generate();
	let foreign_key = SealingKey::generate();
	let file = dir.join("archive");
	Archive::new(&file, 42, &key)
		.apply([text("a", "1", "secret", 1)])
		.unwrap();
	let foreign = Archive::new(&file, 43, &key);
	assert!(foreign.load().is_err());
	assert!(foreign.apply([text("a", "1", "foreign write", 2)]).is_err());
	assert!(Archive::new(&file, 42, &foreign_key).load().is_err());
	assert_eq!(Archive::new(&file, 42, &key).load().unwrap().len(), 1);
}

#[test]
fn unsent_or_deleted_content_is_not_retained() {
	let dir = ScratchDir::new();
	let key = SealingKey::generate();
	let file = dir.join("archive");
	let archive = Archive::new(&file, 42, &key);
	archive
		.apply([
			text("a", "1", "one", 1),
			text("a", "2", "two", 2),
			text("b", "1", "three", 3),
			Change::ForgetMessage {
				conversation_id: "a".into(),
				message_id: "1".into(),
			},
			Change::ForgetConversation("b".into()),
		])
		.unwrap();
	let reopened = Archive::new(&file, 42, &key);
	let records = reopened.load().unwrap();
	assert_eq!(records.len(), 1);
	assert_eq!(records[0].text, "two");
	reopened.clear().unwrap();
	assert!(reopened.load().unwrap().is_empty());
}

#[test]
fn stale_batches_and_invalid_writes_do_not_replace_history() {
	let dir = ScratchDir::new();
	let key = SealingKey::generate();
	let file = dir.join("archive");
	let archive = Archive::new(&file, 42, &key);
	archive.apply([text("a", "1", "new version", 20)]).unwrap();
	archive
		.apply([text("a", "1", "stale version", 10)])
		.unwrap();
	assert!(archive
		.apply([text("a", "2", &"x".repeat(4097), 30)])
		.is_err());
	let records = archive.load().unwrap();
	assert_eq!(records.len(), 1);
	assert_eq!(records[0].text, "new version");
}

#[test]
fn the_archive_keeps_at_most_the_newest_two_thousand_entries() {
	let dir = ScratchDir::new();
	let key = SealingKey::generate();
	let file = dir.join("archive");
	let archive = Archive::new(&file, 42, &key);
	archive
		.apply((0..2_010).map(|i| text("a", &i.to_string(), "test", i)))
		.unwrap();
	let records = archive.load().unwrap();
	assert_eq!(records.len(), 2_000);
	assert_eq!(records[0].timestamp, 2_009);
	assert_eq!(records[1_999].timestamp, 10);
}

#[test]
fn clearing_requires_the_same_account_and_key() {
	let dir = ScratchDir::new();
	let key = SealingKey::generate();
	let foreign_key = SealingKey::generate();
	let file = dir.join("archive");
	let archive = Archive::new(&file, 42, &key);
	archive
		.apply([text("a", "1", "keep until the owner clears it", 1)])
		.unwrap();
	assert!(Archive::new(&file, 17, &key).clear().is_err());
	assert!(Archive::new(&file, 42, &foreign_key).clear().is_err());
	assert_eq!(archive.load().unwrap().len(), 1);
	archive.clear().unwrap();
	assert!(archive.load().unwrap().is_empty());
}
