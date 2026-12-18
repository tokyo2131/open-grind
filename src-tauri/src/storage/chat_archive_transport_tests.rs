use super::chat_archive::Change;
use super::chat_archive_access::AccessContext;
use super::chat_archive_transport::{
	snapshot_changes, ThreadAccess, ThreadRow,
};

fn scope() -> AccessContext {
	AccessContext {
		foreground: 8,
		account_epoch: 1,
		lock_revision: 10,
		pin_set: true,
	}
}

fn row(id: &str, category: &str, status: &str, unsent: bool) -> ThreadRow {
	ThreadRow {
		message_id: id.into(),
		kind: category.into(),
		status: status.into(),
		unsent,
		text: Some("demo".into()),
		timestamp: 1,
	}
}

#[test]
fn only_canonical_threads_owned_by_the_native_account_can_open() {
	let mut transport = ThreadAccess::default();
	assert!(transport.open(scope(), 42, "10:14").is_err());
	assert!(transport.open(scope(), 42, "42:42").is_err());
	assert!(transport.open(scope(), 42, "42:10").is_err());
	assert!(transport.open(scope(), 42, "010:42").is_err());
	let ticket = transport.open(scope(), 42, "10:42").unwrap();
	assert_eq!(transport.thread(scope(), &ticket).unwrap(), "10:42");
}

#[test]
fn old_ticket_or_revision_cannot_overwrite_a_new_thread_snapshot() {
	let mut transport = ThreadAccess::default();
	let ticket = transport.open(scope(), 42, "10:42").unwrap();
	let queued = transport.read_revision(scope(), &ticket).unwrap();
	transport.check_revision(scope(), &ticket, 2).unwrap();
	transport.mark_written(scope(), &ticket, 2).unwrap();
	assert_ne!(transport.read_revision(scope(), &ticket).unwrap(), queued);
	assert!(transport.check_revision(scope(), &ticket, 1).is_err());
	assert!(transport.check_revision(scope(), &ticket, 2).is_err());
	assert!(transport
		.thread(
			AccessContext {
				account_epoch: 2,
				..scope()
			},
			&ticket
		)
		.is_err());
	assert!(transport
		.thread(
			AccessContext {
				foreground: 10,
				..scope()
			},
			&ticket
		)
		.is_err());
	assert!(transport
		.thread(
			AccessContext {
				lock_revision: 12,
				..scope()
			},
			&ticket
		)
		.is_err());

	let active = transport.open(scope(), 42, "42:90").unwrap();
	assert!(transport.thread(scope(), &ticket).is_err());
	assert_eq!(transport.thread(scope(), &active).unwrap(), "42:90");
}

#[test]
fn snapshots_keep_only_confirmed_nonremoved_text_and_never_leak_between_chats()
{
	let rows = [
		row("real", "Text", "sent", false),
		row("unsent", "Text", "sent", true),
		row("unsent", "Text", "sent", false),
		row("in-flight", "Text", "pending", false),
		row("failed", "Text", "error", false),
		row("media", "Image", "sent", false),
		row("expiry", "ExpiringPhoto", "sent", false),
		row("real", "Text", "sent", false),
	];
	let changes = snapshot_changes("10:42", true, rows).unwrap();
	assert!(
		matches!(&changes[0], Change::ForgetConversation(id) if id == "10:42")
	);
	assert_eq!(changes.len(), 2);
	assert!(
		matches!(&changes[1], Change::Save(record) if record.conversation_id == "10:42" && record.message_id == "real")
	);
	assert!(matches!(
		snapshot_changes("10:42", false, [row("hidden", "Text", "sent", false)]).unwrap().as_slice(),
		[Change::ForgetConversation(id)] if id == "10:42"
	));
}
