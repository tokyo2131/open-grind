use std::collections::HashSet;
use std::io;
use std::sync::atomic::{AtomicU64, Ordering};

use super::chat_archive::{Change, TextRecord};
use super::chat_archive_access::AccessContext;
use serde::Deserialize;
#[cfg(target_os = "ios")]
use serde::Serialize;

const MAX_SNAPSHOT_ROWS: usize = 2_000;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ThreadRow {
	pub(super) message_id: String,
	pub(super) kind: String,
	pub(super) status: String,
	pub(super) unsent: bool,
	pub(super) text: Option<String>,
	pub(super) timestamp: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg(target_os = "ios")]
pub(crate) struct ThreadText {
	pub(super) message_id: String,
	pub(super) text: String,
	pub(super) timestamp: u64,
}

#[derive(Default)]
pub(super) struct ThreadAccess {
	active: Option<ActiveThread>,
}

struct ActiveThread {
	scope: AccessContext,
	ticket: String,
	conversation_id: String,
	written: u64,
}

impl ThreadAccess {
	pub(super) fn open(
		&mut self,
		scope: AccessContext,
		account: u64,
		id: &str,
	) -> io::Result<String> {
		let (lower, upper) = id.split_once(':').ok_or_else(denied)?;
		let lower = lower.parse::<u64>().map_err(|_| denied())?;
		let upper = upper.parse::<u64>().map_err(|_| denied())?;
		if lower == 0
			|| lower >= upper
			|| (lower != account && upper != account)
			|| id != format!("{lower}:{upper}")
		{
			return Err(denied());
		}
		static NEXT: AtomicU64 = AtomicU64::new(1);
		let ticket = NEXT.fetch_add(1, Ordering::Relaxed).to_string();
		self.active = Some(ActiveThread {
			scope,
			ticket: ticket.clone(),
			conversation_id: id.to_owned(),
			written: 0,
		});
		Ok(ticket)
	}

	fn current(
		&self,
		scope: AccessContext,
		ticket: &str,
	) -> io::Result<&ActiveThread> {
		self.active
			.as_ref()
			.filter(|active| active.scope == scope && active.ticket == ticket)
			.ok_or_else(denied)
	}

	pub(super) fn thread(
		&self,
		scope: AccessContext,
		ticket: &str,
	) -> io::Result<&str> {
		Ok(&self.current(scope, ticket)?.conversation_id)
	}

	pub(super) fn read_revision(
		&self,
		scope: AccessContext,
		ticket: &str,
	) -> io::Result<u64> {
		Ok(self.current(scope, ticket)?.written)
	}

	pub(super) fn check_revision(
		&self,
		scope: AccessContext,
		ticket: &str,
		revision: u64,
	) -> io::Result<()> {
		if revision <= self.current(scope, ticket)?.written {
			return Err(denied());
		}
		Ok(())
	}

	pub(super) fn mark_written(
		&mut self,
		scope: AccessContext,
		ticket: &str,
		revision: u64,
	) -> io::Result<()> {
		self.check_revision(scope, ticket, revision)?;
		self.active.as_mut().ok_or_else(denied)?.written = revision;
		Ok(())
	}

	#[cfg(target_os = "ios")]
	pub(super) fn close(
		&mut self,
		scope: AccessContext,
		ticket: &str,
	) -> io::Result<()> {
		self.current(scope, ticket)?;
		self.active = None;
		Ok(())
	}
}

pub(super) fn snapshot_changes(
	conversation: &str,
	visible: bool,
	rows: impl IntoIterator<Item = ThreadRow>,
) -> io::Result<Vec<Change>> {
	let mut changes = vec![Change::ForgetConversation(conversation.to_owned())];
	if !visible {
		return Ok(changes);
	}
	let rows: Vec<_> = rows.into_iter().take(MAX_SNAPSHOT_ROWS + 1).collect();
	if rows.len() > MAX_SNAPSHOT_ROWS {
		return Err(io::Error::new(
			io::ErrorKind::InvalidInput,
			"chat snapshot exceeds the local limit",
		));
	}
	let removed: HashSet<_> = rows
		.iter()
		.filter(|row| row.unsent)
		.map(|row| row.message_id.as_str())
		.collect();
	let mut kept = HashSet::new();
	for row in &rows {
		if row.kind != "Text"
			|| row.status != "sent"
			|| removed.contains(row.message_id.as_str())
		{
			continue;
		}
		let Some(text) =
			row.text.as_ref().filter(|text| !text.trim().is_empty())
		else {
			continue;
		};
		if kept.insert(row.message_id.as_str()) {
			changes.push(Change::Save(TextRecord {
				conversation_id: conversation.to_owned(),
				message_id: row.message_id.clone(),
				text: text.clone(),
				timestamp: row.timestamp,
			}));
		}
	}
	Ok(changes)
}

fn denied() -> io::Error {
	io::Error::new(
		io::ErrorKind::PermissionDenied,
		"chat archive thread is unavailable",
	)
}
