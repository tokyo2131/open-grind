use std::fs;
use std::io::ErrorKind;

use super::journal::{Category, Journal, NewEntry};
use super::sealed::SealingKey;
use crate::scratch_dir::ScratchDir;

fn example(category: Category) -> NewEntry {
	NewEntry {
		category,
		occurred_at_ms: 1_800_000_000_000,
		note: "synthetic fixture note 6ad4".to_owned(),
	}
}

#[test]
fn journal_is_sealed_and_only_opens_with_the_correct_key_and_account() {
	let folder = ScratchDir::new();
	let path = folder.join("fixture.sealed");
	let key = SealingKey::generate();
	let other = SealingKey::generate();
	let journal = Journal::new(&path, 101, &key);
	let stored = journal.add(example(Category::Appointment)).unwrap();
	let blob = fs::read(&path).unwrap();
	assert!(!blob.windows(12).any(|part| part == b"synthetic fi"));
	assert_eq!(journal.load().unwrap(), vec![stored]);
	assert_eq!(
		Journal::new(&path, 102, &key).load().unwrap_err().kind(),
		ErrorKind::InvalidData
	);
	assert_eq!(
		Journal::new(&path, 101, &other).load().unwrap_err().kind(),
		ErrorKind::InvalidData
	);
}

#[test]
fn corrupt_ciphertext_is_not_replaced_by_a_new_entry() {
	let folder = ScratchDir::new();
	let path = folder.join("fixture.sealed");
	let key = SealingKey::generate();
	let journal = Journal::new(&path, 101, &key);
	journal.add(example(Category::Test)).unwrap();
	let mut blob = fs::read(&path).unwrap();
	*blob.last_mut().unwrap() ^= 1;
	fs::write(&path, &blob).unwrap();
	assert_eq!(
		journal.add(example(Category::Test)).unwrap_err().kind(),
		ErrorKind::InvalidData
	);
	assert_eq!(fs::read(path).unwrap(), blob);
}

#[test]
fn removing_one_record_preserves_the_others_and_never_reuses_its_identifier() {
	let folder = ScratchDir::new();
	let path = folder.join("fixture.sealed");
	let key = SealingKey::generate();
	let journal = Journal::new(&path, 101, &key);
	let one = journal.add(example(Category::Medication)).unwrap();
	let two = journal.add(example(Category::Encounter)).unwrap();
	assert!(journal.remove(one.id).unwrap());
	assert!(!journal.remove(one.id).unwrap());
	assert_eq!(journal.load().unwrap(), vec![two.clone()]);
	let three = journal.add(example(Category::Test)).unwrap();
	assert!(three.id > two.id);
}

#[test]
fn rejects_oversize_input_without_creating_storage() {
	let folder = ScratchDir::new();
	let path = folder.join("fixture.sealed");
	let key = SealingKey::generate();
	let journal = Journal::new(&path, 101, &key);
	let mut entry = example(Category::Medication);
	entry.note = "a".repeat(1025);
	assert_eq!(
		journal.add(entry).unwrap_err().kind(),
		ErrorKind::InvalidInput
	);
	assert!(!path.exists());
}

#[test]
fn ciphertext_from_the_chat_archive_cannot_be_read_as_a_journal() {
	let folder = ScratchDir::new();
	let path = folder.join("fixture.sealed");
	let key = SealingKey::generate();
	let journal = Journal::new(&path, 101, &key);
	let stored = journal.add(example(Category::Appointment)).unwrap();
	let sealed = fs::read(&path).unwrap();
	let plain = key
		.open("nightgilt:private-journal:1:101", &sealed)
		.unwrap();
	let wrong_domain =
		key.seal("nightgilt:chat-archive:v1:101", &plain).unwrap();
	fs::write(&path, &wrong_domain).unwrap();
	assert_eq!(journal.load().unwrap_err().kind(), ErrorKind::InvalidData);
	fs::write(&path, &sealed).unwrap();
	assert_eq!(journal.load().unwrap(), vec![stored]);
}
