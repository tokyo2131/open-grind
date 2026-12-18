#![cfg_attr(
	not(test),
	allow(dead_code, reason = "search UI is not enabled yet")
)]

//! On-device text history, independent of the live inbox cache. Keep only text
//! and stable message identifiers; never retain media, drafts or provider tokens.
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::Path;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use super::{private_file::replace_private, sealed::SealingKey};

const MAX_RECORDS: usize = 2_000;
const MAX_TEXT_BYTES: usize = 4_096;
const MAX_ID_BYTES: usize = 128;
const MAX_FILE_BYTES: u64 = 10 * 1024 * 1024;
static WRITES: Mutex<()> = Mutex::new(());

#[derive(Clone, Serialize, Deserialize)]
pub(super) struct TextRecord {
	pub(super) conversation_id: String,
	pub(super) message_id: String,
	pub(super) text: String,
	pub(super) timestamp: u64,
}

pub(super) enum Change {
	Save(TextRecord),
	ForgetMessage {
		conversation_id: String,
		message_id: String,
	},
	ForgetConversation(String),
}

pub(super) struct Archive<'a> {
	file: &'a Path,
	context: String,
	key: &'a SealingKey,
}

impl<'a> Archive<'a> {
	pub(super) fn new(
		file: &'a Path,
		account: u64,
		key: &'a SealingKey,
	) -> Self {
		Self {
			file,
			context: format!("nightgilt:chat-archive:v1:{account}"),
			key,
		}
	}

	pub(super) fn load(&self) -> io::Result<Vec<TextRecord>> {
		let file = match File::open(self.file) {
			Ok(file) => file,
			Err(err) if err.kind() == io::ErrorKind::NotFound => {
				return Ok(Vec::new())
			}
			Err(err) => return Err(err),
		};
		let mut bytes = Vec::new();
		file.take(MAX_FILE_BYTES + 1).read_to_end(&mut bytes)?;
		if bytes.len() as u64 > MAX_FILE_BYTES {
			return Err(invalid_archive());
		}
		let data = self
			.key
			.open(&self.context, &bytes)
			.ok_or_else(invalid_archive)?;
		let records: Vec<TextRecord> =
			rmp_serde::from_slice(&data).map_err(|_| invalid_archive())?;
		if records.len() > MAX_RECORDS
			|| records.iter().any(|record| !valid(record))
		{
			return Err(invalid_archive());
		}
		Ok(records)
	}

	pub(super) fn apply(
		&self,
		changes: impl IntoIterator<Item = Change>,
	) -> io::Result<()> {
		let _guard = WRITES.lock().map_err(|_| {
			io::Error::other("chat archive write lock unavailable")
		})?;
		let mut records: HashMap<_, _> = self
			.load()?
			.into_iter()
			.map(|record| {
				(
					(record.conversation_id.clone(), record.message_id.clone()),
					record,
				)
			})
			.collect();
		for change in changes {
			match change {
				Change::Save(record) if valid(&record) => {
					let id = (
						record.conversation_id.clone(),
						record.message_id.clone(),
					);
					match records.entry(id) {
						std::collections::hash_map::Entry::Occupied(
							mut entry,
						) if entry.get().timestamp <= record.timestamp => {
							entry.insert(record);
						}
						std::collections::hash_map::Entry::Vacant(entry) => {
							entry.insert(record);
						}
						std::collections::hash_map::Entry::Occupied(_) => {}
					}
				}
				Change::Save(_) => {
					return Err(io::Error::new(
						io::ErrorKind::InvalidInput,
						"chat archive record is invalid",
					))
				}
				Change::ForgetMessage {
					conversation_id,
					message_id,
				} => {
					records.remove(&(conversation_id, message_id));
				}
				Change::ForgetConversation(conversation_id) => {
					records.retain(|(chat, _), _| chat != &conversation_id);
				}
			}
		}
		let mut values: Vec<_> = records.into_values().collect();
		values.sort_unstable_by(|left, right| {
			right
				.timestamp
				.cmp(&left.timestamp)
				.then_with(|| left.conversation_id.cmp(&right.conversation_id))
				.then_with(|| left.message_id.cmp(&right.message_id))
		});
		values.truncate(MAX_RECORDS);
		if values.is_empty() {
			return self.remove_file();
		}
		let data = rmp_serde::encode::to_vec_named(&values)
			.map_err(|_| invalid_archive())?;
		let sealed = self
			.key
			.seal(&self.context, &data)
			.map_err(|_| io::Error::other("chat archive encryption failed"))?;
		if sealed.len() as u64 > MAX_FILE_BYTES {
			return Err(invalid_archive());
		}
		replace_private(self.file, &sealed)
	}

	pub(super) fn clear(&self) -> io::Result<()> {
		let _guard = WRITES.lock().map_err(|_| {
			io::Error::other("chat archive write lock unavailable")
		})?;
		// Checking the sealed account context also prevents an unrelated
		// account from clearing a file if the caller hands it the wrong path.
		self.load()?;
		self.remove_file()
	}

	fn remove_file(&self) -> io::Result<()> {
		match fs::remove_file(self.file) {
			Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(()),
			result => result,
		}
	}
}

fn invalid_archive() -> io::Error {
	io::Error::new(io::ErrorKind::InvalidData, "chat archive unreadable")
}

fn valid(record: &TextRecord) -> bool {
	!record.conversation_id.is_empty()
		&& record.conversation_id.len() <= MAX_ID_BYTES
		&& !record.message_id.is_empty()
		&& record.message_id.len() <= MAX_ID_BYTES
		&& !record.text.trim().is_empty()
		&& record.text.len() <= MAX_TEXT_BYTES
}
