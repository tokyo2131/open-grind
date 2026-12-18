//! Bounded encrypted personal entries. This storage layer is not a Tauri
//! command; a future iPhone adapter must supply an account from native auth and
//! a dedicated Keychain key after foreground and PIN authorization.

use std::fs::File;
use std::io::{self, Read};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

use super::{private_file::replace_private, sealed::SealingKey};

const VERSION: u16 = 1;
const MAX_ENTRIES: usize = 512;
const MAX_NOTE_BYTES: usize = 1_024;
const MAX_SEALED_BYTES: u64 = 1024 * 1024;
const MAX_YEAR_9999_MS: u64 = 253_402_300_799_999;
const MAX_JS_INTEGER: u64 = 9_007_199_254_740_991;

static WRITES: Mutex<()> = Mutex::new(());

#[derive(Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(Debug))]
#[serde(rename_all = "camelCase")]
pub(crate) enum Category {
	Medication,
	Encounter,
	Test,
	Appointment,
}

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(Debug))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct NewEntry {
	pub(super) category: Category,
	pub(super) occurred_at_ms: u64,
	pub(super) note: String,
}

impl NewEntry {
	fn valid(&self) -> bool {
		self.occurred_at_ms <= MAX_YEAR_9999_MS
			&& self.note.len() <= MAX_NOTE_BYTES
	}
}

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(Debug))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Entry {
	pub(super) id: u64,
	pub(super) details: NewEntry,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Contents {
	version: u16,
	last_id: u64,
	entries: Vec<Entry>,
}

impl Contents {
	fn empty() -> Self {
		Self {
			version: VERSION,
			last_id: 0,
			entries: Vec::new(),
		}
	}

	fn valid(&self) -> bool {
		self.version == VERSION
			&& self.last_id <= MAX_JS_INTEGER
			&& self.entries.len() <= MAX_ENTRIES
			&& self.entries.iter().all(|entry| {
				entry.id > 0
					&& entry.id <= self.last_id
					&& entry.details.valid()
			}) && self.entries.windows(2).all(|pair| pair[0].id < pair[1].id)
	}
}

pub(super) struct Journal<'a> {
	file: &'a Path,
	context: String,
	key: &'a SealingKey,
}

impl<'a> Journal<'a> {
	pub(super) fn new(file: &'a Path, owner: u64, key: &'a SealingKey) -> Self {
		Self {
			file,
			context: format!("nightgilt:private-journal:{VERSION}:{owner}"),
			key,
		}
	}

	pub(super) fn load(&self) -> io::Result<Vec<Entry>> {
		Ok(self.read()?.entries)
	}

	pub(super) fn add(&self, details: NewEntry) -> io::Result<Entry> {
		if !details.valid() {
			return Err(io::Error::new(
				io::ErrorKind::InvalidInput,
				"invalid journal entry",
			));
		}
		let _guard = WRITES.lock().map_err(|_| unavailable())?;
		let mut contents = self.read()?;
		if contents.entries.len() >= MAX_ENTRIES
			|| contents.last_id >= MAX_JS_INTEGER
		{
			return Err(io::Error::other("private journal limit reached"));
		}
		contents.last_id += 1;
		let entry = Entry {
			id: contents.last_id,
			details,
		};
		contents.entries.push(entry.clone());
		self.write(&contents)?;
		Ok(entry)
	}

	pub(super) fn remove(&self, id: u64) -> io::Result<bool> {
		let _guard = WRITES.lock().map_err(|_| unavailable())?;
		let mut contents = self.read()?;
		let Ok(index) =
			contents.entries.binary_search_by_key(&id, |entry| entry.id)
		else {
			return Ok(false);
		};
		contents.entries.remove(index);
		self.write(&contents)?;
		Ok(true)
	}

	fn read(&self) -> io::Result<Contents> {
		let file = match File::open(self.file) {
			Ok(file) => file,
			Err(error) if error.kind() == io::ErrorKind::NotFound => {
				return Ok(Contents::empty())
			}
			Err(_) => return Err(unavailable()),
		};
		let metadata = file.metadata().map_err(|_| unavailable())?;
		if !metadata.is_file() || metadata.permissions().mode() & 0o077 != 0 {
			return Err(unavailable());
		}
		let mut bytes = Vec::new();
		file.take(MAX_SEALED_BYTES + 1)
			.read_to_end(&mut bytes)
			.map_err(|_| unavailable())?;
		if bytes.len() as u64 > MAX_SEALED_BYTES {
			return Err(unreadable());
		}
		let plaintext = Zeroizing::new(
			self.key
				.open(&self.context, &bytes)
				.ok_or_else(unreadable)?,
		);
		let data: Contents =
			rmp_serde::from_slice(&plaintext).map_err(|_| unreadable())?;
		if !data.valid() {
			return Err(unreadable());
		}
		Ok(data)
	}

	fn write(&self, data: &Contents) -> io::Result<()> {
		let plaintext =
			Zeroizing::new(rmp_serde::to_vec(data).map_err(|_| unavailable())?);
		let sealed = self
			.key
			.seal(&self.context, &plaintext)
			.map_err(|_| unavailable())?;
		if sealed.len() as u64 > MAX_SEALED_BYTES {
			return Err(unavailable());
		}
		replace_private(self.file, &sealed).map_err(|_| unavailable())
	}
}

fn unavailable() -> io::Error {
	io::Error::other("private journal unavailable")
}

fn unreadable() -> io::Error {
	io::Error::new(io::ErrorKind::InvalidData, "private journal is unreadable")
}
