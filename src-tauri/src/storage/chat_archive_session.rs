#![cfg_attr(
	not(test),
	allow(dead_code, reason = "consent and search UI are not enabled yet")
)]

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use super::chat_archive::{Archive, Change, TextRecord};
use super::private_file::replace_private;
use super::sealed::SealingKey;

// The production adapter must be device-only protected storage. Never store the
// consent envelope alongside the ciphertext or silently fall back to plaintext.
pub(super) trait ConsentVault {
	fn read(&self) -> io::Result<Option<Vec<u8>>>;
	fn put(&self, bytes: &[u8]) -> io::Result<()>;
	fn erase(&self) -> io::Result<()>;
}

impl<V: ConsentVault> ConsentVault for &V {
	fn read(&self) -> io::Result<Option<Vec<u8>>> {
		(*self).read()
	}
	fn put(&self, bytes: &[u8]) -> io::Result<()> {
		(*self).put(bytes)
	}
	fn erase(&self) -> io::Result<()> {
		(*self).erase()
	}
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) struct Lease {
	account: u64,
	epoch: u64,
}

pub(super) struct SessionArchive<V> {
	file: PathBuf,
	vault: V,
	active: Option<Lease>,
	revocation_pending: Option<u64>,
}

impl<V: ConsentVault> SessionArchive<V> {
	pub(super) fn new(file: &Path, vault: V) -> Self {
		Self {
			file: file.to_path_buf(),
			vault,
			active: None,
			revocation_pending: None,
		}
	}

	// Called by the authenticated native session owner, never with a profile ID
	// supplied by the webview. A random token is unnecessary: leases stay native.
	pub(super) fn bind(&mut self, account: Option<u64>) -> Option<Lease> {
		if account != self.active.map(|lease| lease.account) {
			self.active = account.filter(|id| *id != 0).map(new_lease);
		}
		self.active
	}

	pub(super) fn is_enabled(&self, lease: Lease) -> io::Result<bool> {
		self.require_active(lease)?;
		if self.revocation_blocked()? {
			return Ok(false);
		}
		Ok(self
			.consent()?
			.is_some_and(|(account, _)| account == lease.account))
	}

	pub(super) fn enable(&self, lease: Lease) -> io::Result<()> {
		self.require_active(lease)?;
		if self.revocation_blocked()? {
			return Err(denied());
		}
		if let Some((owner, _)) = self.consent()? {
			return if owner == lease.account {
				Ok(())
			} else {
				Err(denied())
			};
		}
		// With no protected key, anything left at our dedicated file path is
		// unreadable. Do not carry ciphertext from a prior opt-in forward.
		remove_if_present(&self.file)?;
		let key = SealingKey::generate();
		self.vault.put(
			&[lease.account.to_be_bytes().as_slice(), key.as_bytes()].concat(),
		)
	}

	pub(super) fn read(&self, lease: Lease) -> io::Result<Vec<TextRecord>> {
		let key = self.active_key(lease)?;
		Archive::new(&self.file, lease.account, &key).load()
	}

	pub(super) fn write(
		&self,
		lease: Lease,
		changes: impl IntoIterator<Item = Change>,
	) -> io::Result<()> {
		let key = self.active_key(lease)?;
		Archive::new(&self.file, lease.account, &key).apply(changes)
	}

	pub(super) fn disable(&mut self, lease: Lease) -> io::Result<()> {
		self.require_active(lease)?;
		// A delayed write from this opt-in must not survive disable/re-enable.
		self.active = Some(new_lease(lease.account));
		self.revoke(lease.account)
	}

	pub(super) fn retire(&mut self, lease: Lease) -> io::Result<()> {
		self.require_active(lease)?;
		self.active = None;
		self.revoke(lease.account)
	}

	fn require_active(&self, lease: Lease) -> io::Result<()> {
		if Some(lease) != self.active {
			return Err(denied());
		}
		Ok(())
	}

	fn active_key(&self, lease: Lease) -> io::Result<SealingKey> {
		self.require_active(lease)?;
		if self.revocation_blocked()? {
			return Err(denied());
		}
		self.consent()?
			.filter(|(owner, _)| *owner == lease.account)
			.map(|(_, key)| key)
			.ok_or_else(denied)
	}

	fn consent(&self) -> io::Result<Option<(u64, SealingKey)>> {
		let Some(bytes) = self.vault.read()? else {
			return Ok(None);
		};
		let invalid = || {
			io::Error::new(
				io::ErrorKind::InvalidData,
				"chat archive consent is unreadable",
			)
		};
		let (account, key) = bytes.split_at_checked(8).ok_or_else(invalid)?;
		let account =
			u64::from_be_bytes(account.try_into().map_err(|_| invalid())?);
		let key = SealingKey::from_bytes(key).ok_or_else(invalid)?;
		Ok(Some((account, key)))
	}

	fn revoke(&mut self, account: u64) -> io::Result<()> {
		if self
			.revocation_pending
			.is_some_and(|owner| owner != account)
		{
			return Err(denied());
		}
		self.revocation_pending = Some(account);
		let existing = match self.consent() {
			Ok(existing) => existing,
			Err(error) => {
				self.persist_revocation()?;
				return Err(error);
			}
		};
		if existing
			.as_ref()
			.is_some_and(|(owner, _)| *owner != account)
		{
			return Err(denied());
		}
		// Erase the only persistent copy of the key before removing ciphertext.
		// That way a file removal failure cannot leave readable chat data behind.
		if existing.is_some() {
			self.persist_revocation()?;
			self.vault.erase()?;
		}
		if self.vault.read()?.is_some() {
			return Err(io::Error::other(
				"chat archive consent was not erased",
			));
		}
		remove_if_present(&self.file)?;
		remove_if_present(&self.revocation_marker())?;
		self.revocation_pending = None;
		Ok(())
	}

	fn revocation_marker(&self) -> PathBuf {
		self.file.with_extension("revocation-pending")
	}

	fn revocation_blocked(&self) -> io::Result<bool> {
		if self.revocation_pending.is_some() {
			return Ok(true);
		}
		match fs::symlink_metadata(self.revocation_marker()) {
			Ok(_) => Ok(true),
			Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
			Err(error) => Err(error),
		}
	}

	fn persist_revocation(&self) -> io::Result<()> {
		// The directory isn't created here: without prior opt-in there
		// is no archive directory and nothing that can be reopened.
		if let Some(parent) = self.file.parent() {
			if parent.try_exists()? {
				replace_private(&self.revocation_marker(), b"1")?;
			}
		}
		Ok(())
	}
}

fn new_lease(account: u64) -> Lease {
	static NEXT: AtomicU64 = AtomicU64::new(1);
	Lease {
		account,
		epoch: NEXT.fetch_add(1, Ordering::Relaxed),
	}
}

fn remove_if_present(file: &Path) -> io::Result<()> {
	match fs::remove_file(file) {
		Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(()),
		result => result,
	}
}

fn denied() -> io::Error {
	io::Error::new(
		io::ErrorKind::PermissionDenied,
		"chat archive is unavailable for this session",
	)
}

#[cfg(target_os = "ios")]
struct IphoneConsentVault {
	directory: PathBuf,
	name: &'static str,
}

#[cfg(target_os = "ios")]
impl IphoneConsentVault {
	fn entry(&self) -> io::Result<super::Entry> {
		super::keyring::protected_local_entry(self.name)
			.map_err(|_| vault_error())
	}
}

#[cfg(target_os = "ios")]
impl ConsentVault for IphoneConsentVault {
	fn read(&self) -> io::Result<Option<Vec<u8>>> {
		match self.entry()?.get_secret() {
			Ok(bytes) => Ok(Some(bytes)),
			Err(keyring_core::Error::NoEntry) => Ok(None),
			Err(_) => Err(vault_error()),
		}
	}

	fn put(&self, bytes: &[u8]) -> io::Result<()> {
		// Consent must not be stored if the archive folder cannot be excluded
		// from backups. Nothing creates this directory until explicit opt-in.
		crate::backup_exclusion::prepare_private_directory(&self.directory)?;
		self.entry()?.set_secret(bytes).map_err(|_| vault_error())
	}

	fn erase(&self) -> io::Result<()> {
		match self.entry()?.delete_credential() {
			Ok(()) | Err(keyring_core::Error::NoEntry) => Ok(()),
			Err(_) => Err(vault_error()),
		}
	}
}

#[cfg(target_os = "ios")]
fn vault_error() -> io::Error {
	io::Error::other("protected chat archive consent is unavailable")
}

#[cfg(target_os = "ios")]
pub(crate) mod iphone_access {
	pub(crate) mod journal;
	use super::*;
	use crate::state::AppState;
	use crate::storage::chat_archive_access::{
		AccessContext, ArchiveAccess, VerificationAttempt,
	};
	use crate::storage::chat_archive_transport::{
		snapshot_changes, ThreadAccess, ThreadRow, ThreadText,
	};
	use std::time::{SystemTime, UNIX_EPOCH};
	use tauri::{AppHandle, Manager, WebviewWindow};

	extern "C" {
		fn og_install_archive_lifecycle();
		fn og_archive_foreground_epoch() -> u64;
	}

	struct NativeArchive {
		index: SessionArchive<IphoneConsentVault>,
		journal_index: SessionArchive<IphoneConsentVault>,
		journal_view: Option<journal::View>,
		access: ArchiveAccess,
		threads: ThreadAccess,
	}

	pub(crate) struct IphoneChatArchive(std::sync::Mutex<NativeArchive>);

	impl IphoneChatArchive {
		pub(crate) fn new(
			base: &Path,
			session: Option<&grindr::Session>,
		) -> Self {
			let owner =
				session.and_then(crate::api::session_recovery::profile_id_of);
			let secured = |directory: PathBuf, file: &str, name| {
				let mut index = SessionArchive::new(
					&directory.join(file),
					IphoneConsentVault { directory, name },
				);
				index.bind(owner);
				index
			};
			Self(std::sync::Mutex::new(NativeArchive {
				index: secured(
					base.join("nightgilt-offline-chat"),
					"history.sealed",
					super::super::CHAT_ARCHIVE_CONSENT,
				),
				journal_index: secured(
					base.join("nightgilt-private-journal"),
					"entries.sealed",
					super::super::JOURNAL_CONSENT,
				),
				journal_view: None,
				access: ArchiveAccess::default(),
				threads: ThreadAccess::default(),
			}))
		}

		pub(crate) fn observe(&self, account: Option<u64>) -> io::Result<()> {
			let mut archive = self.0.lock().map_err(|_| vault_error())?;
			let retired = archive
				.index
				.active
				.filter(|lease| Some(lease.account) != account)
				.map(|lease| {
					archive.access.invalidate();
					archive.threads = ThreadAccess::default();
					archive.index.retire(lease)
				})
				.transpose();
			archive.index.bind(account);
			let journal_retired = archive
				.journal_index
				.active
				.filter(|lease| Some(lease.account) != account)
				.map(|lease| {
					archive.journal_view = None;
					archive.journal_index.retire(lease)
				})
				.transpose();
			archive.journal_index.bind(account);
			retired.and(journal_retired).map(|_| ())
		}
	}

	pub(crate) fn install_lifecycle(app: &AppHandle) {
		let _ = app
			.run_on_main_thread(|| unsafe { og_install_archive_lifecycle() });
	}

	fn active_profile(session: &grindr::Session) -> Option<u64> {
		let token = session.token.as_ref()?;
		let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs();
		if token.expires_at <= now || token.restriction.is_some() {
			return None;
		}
		crate::api::session_recovery::profile_id_of(session)
	}

	fn context(lease: Lease) -> io::Result<AccessContext> {
		let foreground = unsafe { og_archive_foreground_epoch() };
		if foreground == 0 {
			return Err(denied());
		}
		let (lock_revision, pin_set) =
			crate::app_lock::archive_pin_state().ok_or_else(denied)?;
		if unsafe { og_archive_foreground_epoch() } != foreground {
			return Err(denied());
		}
		Ok(AccessContext {
			foreground,
			account_epoch: lease.epoch,
			lock_revision,
			pin_set,
		})
	}

	fn with_context<T>(
		app: &AppHandle,
		use_scope: impl FnOnce(
			&mut NativeArchive,
			Lease,
			AccessContext,
		) -> io::Result<T>,
	) -> io::Result<T> {
		let managed =
			app.try_state::<IphoneChatArchive>().ok_or_else(denied)?;
		let state = app.try_state::<AppState>().ok_or_else(denied)?;
		let client = state.client().map_err(|_| denied())?;
		let receiver = client.session_receiver();
		// Keep the native authenticated session stable while authorizing an
		// operation. A delayed call cannot use a profile chosen by the UI.
		let session = receiver.borrow();
		let profile = session
			.as_ref()
			.and_then(active_profile)
			.ok_or_else(denied)?;
		let mut state = managed.0.lock().map_err(|_| vault_error())?;
		let lease = state
			.index
			.active
			.filter(|lease| lease.account == profile)
			.ok_or_else(denied)?;
		let result = use_scope(&mut state, lease, context(lease)?);
		drop(session);
		result
	}

	pub(crate) fn begin_verification(
		app: &AppHandle,
	) -> Option<VerificationAttempt> {
		with_context(app, |state, _, scope| Ok(state.access.begin(Some(scope))))
			.ok()
			.flatten()
	}

	pub(crate) fn finish_verification(
		app: &AppHandle,
		attempt: Option<VerificationAttempt>,
	) {
		if let Some(attempt) = attempt {
			let _ = with_context(app, |state, _, scope| {
				state.access.finish(attempt, Some(scope), true);
				Ok(())
			});
		}
	}

	fn permission_error(_: io::Error) -> String {
		"Local chat history is unavailable in this session.".to_owned()
	}

	fn require_thread_access(
		state: &NativeArchive,
		lease: Lease,
		scope: AccessContext,
	) -> io::Result<()> {
		if !state.access.allows(Some(scope))
			|| !state.index.is_enabled(lease)?
		{
			return Err(denied());
		}
		Ok(())
	}

	fn require_main_window(window: &WebviewWindow) -> Result<(), String> {
		if window.label() != crate::MAIN_WINDOW_LABEL {
			return Err(permission_error(denied()));
		}
		Ok(())
	}

	#[tauri::command]
	pub(crate) fn chat_archive_open_thread(
		app: AppHandle,
		window: WebviewWindow,
		conversation_id: String,
		visible: bool,
	) -> Result<String, String> {
		require_main_window(&window)?;
		if !visible {
			return Err(permission_error(denied()));
		}
		with_context(&app, |state, lease, scope| {
			require_thread_access(state, lease, scope)?;
			if context(lease)? != scope {
				return Err(denied());
			}
			state.threads.open(scope, lease.account, &conversation_id)
		})
		.map_err(permission_error)
	}

	#[tauri::command]
	pub(crate) async fn chat_archive_read_thread(
		app: AppHandle,
		window: WebviewWindow,
		ticket: String,
	) -> Result<Vec<ThreadText>, String> {
		require_main_window(&window)?;
		let worker = app.clone();
		let requested = ticket.clone();
		let (revision, rows) =
			tauri::async_runtime::spawn_blocking(move || {
				with_context(&worker, |state, lease, scope| {
					require_thread_access(state, lease, scope)?;
					let revision =
						state.threads.read_revision(scope, &requested)?;
					let thread = state.threads.thread(scope, &requested)?;
					let rows: Vec<_> = state
						.index
						.read(lease)?
						.into_iter()
						.filter(|record| record.conversation_id == thread)
						.map(|record| ThreadText {
							message_id: record.message_id,
							text: record.text,
							timestamp: record.timestamp,
						})
						.collect();
					Ok((revision, rows))
				})
			})
			.await
			.map_err(|_| permission_error(denied()))?
			.map_err(permission_error)?;
		// The asynchronous reply cannot leave native storage after the ticket,
		// consent or lock/foreground scope has been replaced.
		with_context(&app, |state, lease, scope| {
			require_thread_access(state, lease, scope)?;
			if state.threads.read_revision(scope, &ticket)? != revision
				|| context(lease)? != scope
			{
				return Err(denied());
			}
			Ok(rows)
		})
		.map_err(permission_error)
	}

	#[tauri::command]
	pub(crate) async fn chat_archive_replace_thread(
		app: AppHandle,
		window: WebviewWindow,
		ticket: String,
		revision: u64,
		visible: bool,
		rows: Vec<ThreadRow>,
	) -> Result<(), String> {
		require_main_window(&window)?;
		tauri::async_runtime::spawn_blocking(move || {
			with_context(&app, |state, lease, scope| {
				require_thread_access(state, lease, scope)?;
				state.threads.check_revision(scope, &ticket, revision)?;
				let thread = state.threads.thread(scope, &ticket)?;
				let changes = snapshot_changes(thread, visible, rows)?;
				if context(lease)? != scope {
					return Err(denied());
				}
				state.index.write(lease, changes)?;
				state.threads.mark_written(scope, &ticket, revision)?;
				if !visible {
					state.threads.close(scope, &ticket)?;
				}
				Ok(())
			})
		})
		.await
		.map_err(|_| permission_error(denied()))?
		.map_err(permission_error)
	}

	#[tauri::command]
	pub(crate) fn chat_archive_close_thread(
		app: AppHandle,
		window: WebviewWindow,
		ticket: String,
	) -> Result<(), String> {
		require_main_window(&window)?;
		with_context(&app, |state, _, scope| {
			state.threads.close(scope, &ticket)
		})
		.map_err(permission_error)
	}

	// Consent still defaults to off.
	#[tauri::command]
	pub(crate) fn chat_archive_consent(
		app: AppHandle,
		window: WebviewWindow,
	) -> Result<bool, String> {
		if window.label() != crate::MAIN_WINDOW_LABEL {
			return Err(permission_error(denied()));
		}
		with_context(&app, |state, lease, scope| {
			if !state.access.allows(Some(scope)) {
				return Err(denied());
			}
			let enabled = state.index.is_enabled(lease)?;
			if context(lease)? != scope {
				return Err(denied());
			}
			Ok(enabled)
		})
		.map_err(permission_error)
	}

	#[tauri::command]
	pub(crate) fn chat_archive_set_enabled(
		app: AppHandle,
		window: WebviewWindow,
		enabled: bool,
	) -> Result<(), String> {
		if window.label() != crate::MAIN_WINDOW_LABEL {
			return Err(permission_error(denied()));
		}
		with_context(&app, |state, lease, scope| {
			if !state.access.allows(Some(scope)) {
				return Err(denied());
			}
			if !enabled {
				state.index.disable(lease)?;
				state.access.invalidate();
				state.threads = ThreadAccess::default();
				return Ok(());
			}
			let was_enabled = state.index.is_enabled(lease)?;
			state.index.enable(lease)?;
			if context(lease).ok() != Some(scope) {
				// Don't leave a first-time opt-in after authorization was
				// interrupted. A failed purge keeps the revocation marker.
				if !was_enabled {
					state.index.disable(lease)?;
					state.access.invalidate();
				}
				return Err(denied());
			}
			Ok(())
		})
		.map_err(permission_error)
	}
}

#[cfg(target_os = "ios")]
pub(crate) use iphone_access::{
	begin_verification, finish_verification, install_lifecycle,
	IphoneChatArchive,
};
