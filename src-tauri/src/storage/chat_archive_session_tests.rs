use std::cell::RefCell;
use std::io;

use super::chat_archive::{Change, TextRecord};
use super::chat_archive_session::{ConsentVault, SessionArchive};
use crate::scratch_dir::ScratchDir;

#[derive(Default)]
struct MemoryVault(RefCell<Option<Vec<u8>>>);

impl ConsentVault for MemoryVault {
	fn read(&self) -> io::Result<Option<Vec<u8>>> {
		Ok(self.0.borrow().clone())
	}
	fn put(&self, bytes: &[u8]) -> io::Result<()> {
		*self.0.borrow_mut() = Some(bytes.to_vec());
		Ok(())
	}
	fn erase(&self) -> io::Result<()> {
		*self.0.borrow_mut() = None;
		Ok(())
	}
}

fn row() -> Change {
	Change::Save(TextRecord {
		conversation_id: "demo".into(),
		message_id: "1".into(),
		text: "synthetic".into(),
		timestamp: 1,
	})
}

#[test]
fn it_writes_nothing_before_opt_in_and_reopens_for_the_same_account() {
	let dir = ScratchDir::new();
	let file = dir.join("archive");
	let vault = MemoryVault::default();
	{
		let mut index = SessionArchive::new(&file, &vault);
		let lease = index.bind(Some(42)).unwrap();
		assert!(!index.is_enabled(lease).unwrap());
		assert!(index.write(lease, [row()]).is_err());
		assert!(vault.read().unwrap().is_none());
		assert!(!file.exists());
		index.enable(lease).unwrap();
		index.write(lease, [row()]).unwrap();
	}
	let mut index = SessionArchive::new(&file, &vault);
	let lease = index.bind(Some(42)).unwrap();
	assert!(index.is_enabled(lease).unwrap());
	assert_eq!(index.read(lease).unwrap()[0].text, "synthetic");
}

#[test]
fn account_change_and_same_account_relogin_reject_stale_leases() {
	let dir = ScratchDir::new();
	let vault = MemoryVault::default();
	let file = dir.join("archive");
	let mut index = SessionArchive::new(&file, &vault);
	let original = index.bind(Some(42)).unwrap();
	index.enable(original).unwrap();
	index.write(original, [row()]).unwrap();
	index.retire(original).unwrap();
	assert!(!file.exists());
	assert!(vault.read().unwrap().is_none());
	let foreign = index.bind(Some(43)).unwrap();
	assert!(index.read(original).is_err());
	assert!(index.write(original, [row()]).is_err());
	assert!(!index.is_enabled(foreign).unwrap());
	index.retire(foreign).unwrap();
	let same_account = index.bind(Some(42)).unwrap();
	index.enable(same_account).unwrap();
	assert!(index.write(original, [row()]).is_err());
	assert!(index.read(same_account).unwrap().is_empty());
}

#[test]
fn consent_for_another_account_cannot_be_read_or_overwritten() {
	let dir = ScratchDir::new();
	let vault = MemoryVault::default();
	let file = dir.join("archive");
	let mut writer = SessionArchive::new(&file, &vault);
	let own = writer.bind(Some(42)).unwrap();
	writer.enable(own).unwrap();
	writer.write(own, [row()]).unwrap();

	let mut foreign = SessionArchive::new(&file, &vault);
	let lease = foreign.bind(Some(43)).unwrap();
	assert!(!foreign.is_enabled(lease).unwrap());
	assert!(foreign.read(lease).is_err());
	assert!(foreign.enable(lease).is_err());
	assert!(foreign.disable(lease).is_err());
	assert_eq!(writer.read(own).unwrap().len(), 1);
}

#[test]
fn explicit_opt_out_erases_consent_and_files() {
	let dir = ScratchDir::new();
	let vault = MemoryVault::default();
	let file = dir.join("archive");
	let mut index = SessionArchive::new(&file, &vault);
	let lease = index.bind(Some(42)).unwrap();
	index.enable(lease).unwrap();
	index.write(lease, [row()]).unwrap();
	index.disable(lease).unwrap();
	assert!(!file.exists());
	assert!(vault.read().unwrap().is_none());
	let fresh = index.bind(Some(42)).unwrap();
	assert!(!index.is_enabled(fresh).unwrap());
	index.enable(fresh).unwrap();
	assert!(index.write(lease, [row()]).is_err());
	assert!(index.read(fresh).unwrap().is_empty());
}

#[test]
fn a_vault_read_error_during_opt_out_cannot_reopen_history_after_restart() {
	use std::cell::Cell;
	struct IntermittentVault {
		data: MemoryVault,
		fail_read: Cell<bool>,
	}
	impl ConsentVault for IntermittentVault {
		fn read(&self) -> io::Result<Option<Vec<u8>>> {
			if self.fail_read.replace(false) {
				return Err(io::Error::other("vault temporarily unavailable"));
			}
			self.data.read()
		}
		fn put(&self, bytes: &[u8]) -> io::Result<()> {
			self.data.put(bytes)
		}
		fn erase(&self) -> io::Result<()> {
			self.data.erase()
		}
	}
	let dir = ScratchDir::new();
	let file = dir.join("archive");
	let vault = IntermittentVault {
		data: MemoryVault::default(),
		fail_read: Cell::new(false),
	};
	let mut index = SessionArchive::new(&file, &vault);
	let lease = index.bind(Some(42)).unwrap();
	index.enable(lease).unwrap();
	index.write(lease, [row()]).unwrap();
	vault.fail_read.set(true);
	assert!(index.disable(lease).is_err());
	let lease = index.bind(Some(42)).unwrap();
	assert!(!index.is_enabled(lease).unwrap());
	assert!(index.read(lease).is_err());
	assert!(index.write(lease, [row()]).is_err());

	let mut reopened = SessionArchive::new(&file, &vault);
	let lease = reopened.bind(Some(42)).unwrap();
	assert!(!reopened.is_enabled(lease).unwrap());
	assert!(reopened.read(lease).is_err());
	assert!(reopened.enable(lease).is_err());
	reopened.disable(lease).unwrap();
	assert!(!file.exists());
}

#[test]
fn the_ios_reinstall_erase_list_includes_the_archive_consent_slot() {
	assert!(
		super::IOS_INSTALL_ACCOUNTS.contains(&"nightgilt-chat-archive-consent")
	);
	assert!(!super::ACCOUNTS.contains(&"nightgilt-chat-archive-consent"));
}
