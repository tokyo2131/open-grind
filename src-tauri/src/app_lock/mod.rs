use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Instant;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use zeroize::Zeroize;

use crate::storage::{entry, APP_LOCK_ACCOUNT as ENTRY};

#[cfg(target_os = "ios")]
mod ios;
mod lockout;

use lockout::Now;

/// Length of PINs set before 6-digit PINs existed, and of records that
/// carry no length.
pub(crate) const PIN_LENGTH: usize = 4;
/// Lengths a PIN may have. Existing 4-digit PINs keep working.
pub(crate) const PIN_LENGTHS: [usize; 2] = [PIN_LENGTH, 6];
/// Hash rounds for new and re-saved records. Older records keep the count
/// they were saved with and are re-hashed at this count after the next
/// correct PIN.
const ITERATIONS: u32 = if cfg!(test) { 20_000 } else { 100_000 };
const VERSION: u8 = 1;

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", tag = "reason", content = "detail")]
pub enum AppLockError {
	InvalidPin,
	WrongPin,
	/// Too many wrong PINs: no PIN is checked for this many more seconds.
	LockedOut(u64),
	NotSet,
	BiometricsUnavailable,
	#[cfg_attr(not(target_os = "ios"), allow(dead_code))]
	BiometricsFailed,
	Store(String),
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppLockStatus {
	enabled: bool,
	biometrics: bool,
	biometrics_available: bool,
	/// Digits in the stored PIN, so the lock screen knows when to submit.
	pin_length: usize,
	/// Seconds before another PIN may be tried; 0 when it may be tried now.
	lockout_seconds: u64,
}

fn default_digits() -> usize {
	PIN_LENGTH
}

#[derive(Debug, Serialize, Deserialize)]
struct Record {
	v: u8,
	salt: String,
	hash: String,
	iterations: u32,
	biometrics: bool,
	#[serde(default = "default_digits")]
	digits: usize,
	/// Wrong PINs in a row since the last correct one.
	#[serde(default)]
	failures: u32,
	/// Unix seconds of the last wrong PIN.
	#[serde(default)]
	last_failure: u64,
}

/// Held for the whole of every PIN check, so two checks can't both read the
/// same failure count, and holding this process's monotonic stamp of the last
/// wrong PIN.
static ATTEMPTS: Mutex<Option<Instant>> = Mutex::new(None);

fn attempts() -> MutexGuard<'static, Option<Instant>> {
	ATTEMPTS.lock().unwrap_or_else(PoisonError::into_inner)
}

fn consume_pin(mut pin: String) -> Result<Vec<u8>, AppLockError> {
	let valid = PIN_LENGTHS.contains(&pin.len())
		&& pin.bytes().all(|byte| byte.is_ascii_digit());
	if !valid {
		pin.zeroize();
		return Err(AppLockError::InvalidPin);
	}
	let bytes = pin.as_bytes().to_vec();
	pin.zeroize();
	Ok(bytes)
}

pub(crate) fn derive(pin: &[u8], salt: &[u8], iterations: u32) -> [u8; 32] {
	let mut digest = Sha256::new()
		.chain_update(salt)
		.chain_update(pin)
		.finalize();
	let rounds = iterations.max(1);
	for _ in 1..rounds {
		digest = Sha256::new()
			.chain_update(salt)
			.chain_update(digest)
			.finalize();
	}
	digest.into()
}

fn same(left: &[u8], right: &[u8]) -> bool {
	if left.len() != right.len() {
		return false;
	}
	let mut diff = 0u8;
	for (left, right) in left.iter().zip(right) {
		diff |= left ^ right;
	}
	diff == 0
}

fn load() -> Result<Option<Record>, AppLockError> {
	let entry =
		entry(ENTRY).map_err(|error| AppLockError::Store(error.to_string()))?;
	match entry.get_secret() {
		Ok(bytes) => serde_json::from_slice(&bytes)
			.map(Some)
			.map_err(|error| AppLockError::Store(error.to_string())),
		Err(keyring_core::Error::NoEntry) => Ok(None),
		Err(error) => Err(AppLockError::Store(error.to_string())),
	}
}

fn save(record: &Record) -> Result<(), AppLockError> {
	let bytes = serde_json::to_vec(record)
		.map_err(|error| AppLockError::Store(error.to_string()))?;
	let entry =
		entry(ENTRY).map_err(|error| AppLockError::Store(error.to_string()))?;
	entry
		.set_secret(&bytes)
		.map_err(|error| AppLockError::Store(error.to_string()))
}

fn matches(record: &Record, pin: &[u8]) -> Result<bool, AppLockError> {
	let salt = STANDARD
		.decode(&record.salt)
		.map_err(|error| AppLockError::Store(error.to_string()))?;
	let expected = STANDARD
		.decode(&record.hash)
		.map_err(|error| AppLockError::Store(error.to_string()))?;
	Ok(same(&derive(pin, &salt, record.iterations), &expected))
}

fn fresh(pin: &[u8], biometrics: bool) -> Result<Record, AppLockError> {
	let mut salt = [0u8; 16];
	getrandom::fill(&mut salt)
		.map_err(|error| AppLockError::Store(error.to_string()))?;
	let hash = derive(pin, &salt, ITERATIONS);
	Ok(Record {
		v: VERSION,
		salt: STANDARD.encode(salt),
		hash: STANDARD.encode(hash),
		iterations: ITERATIONS,
		biometrics,
		digits: pin.len(),
		failures: 0,
		last_failure: 0,
	})
}

fn wait_left(record: &Record, last_failure: Option<Instant>, now: Now) -> u64 {
	lockout::remaining(record.failures, record.last_failure, last_failure, now)
}

/// Checks `pin` against the stored one, refusing to check at all while a wait
/// from earlier wrong PINs is running. A wrong PIN is counted and saved before
/// the answer goes back, and a save that fails refuses the PIN, so quitting
/// the app or a Keychain error never resets the count. A correct PIN clears
/// it and re-hashes a record saved with fewer rounds.
fn attempt(
	slot: &mut Option<Instant>,
	pin: &[u8],
	now: Now,
) -> Result<Record, AppLockError> {
	let Some(mut record) = load()? else {
		return Err(AppLockError::NotSet);
	};
	let wait = wait_left(&record, *slot, now);
	if wait > 0 {
		return Err(AppLockError::LockedOut(wait));
	}
	if !matches(&record, pin)? {
		record.failures = record.failures.saturating_add(1);
		record.last_failure = now.wall;
		*slot = Some(now.mono);
		save(&record)?;
		let wait = lockout::wait_after(record.failures);
		return Err(if wait > 0 {
			AppLockError::LockedOut(wait)
		} else {
			AppLockError::WrongPin
		});
	}
	*slot = None;
	if record.iterations < ITERATIONS {
		record = fresh(pin, record.biometrics)?;
		save(&record)?;
	} else if record.failures != 0 {
		record.failures = 0;
		record.last_failure = 0;
		save(&record)?;
	}
	Ok(record)
}

fn check(pin: String, now: Now) -> Result<Record, AppLockError> {
	let mut pin = consume_pin(pin)?;
	let mut slot = attempts();
	let result = attempt(&mut slot, &pin, now);
	pin.zeroize();
	result
}

pub(crate) fn set_pin(
	pin: String,
	current: Option<String>,
) -> Result<(), AppLockError> {
	set_pin_at(pin, current, Now::read())
}

fn set_pin_at(
	pin: String,
	current: Option<String>,
	now: Now,
) -> Result<(), AppLockError> {
	let mut pin = consume_pin(pin)?;
	let result = (|| {
		let existing = {
			let _slot = attempts();
			load()?
		};
		let biometrics = if existing.is_some() {
			let current = current.ok_or(AppLockError::WrongPin)?;
			check(current, now)?.biometrics
		} else if current.is_some() {
			return Err(AppLockError::WrongPin);
		} else {
			false
		};
		let _slot = attempts();
		save(&fresh(&pin, biometrics)?)
	})();
	pin.zeroize();
	result
}

pub(crate) fn verify_pin(pin: String) -> Result<(), AppLockError> {
	verify_pin_at(pin, Now::read())
}

fn verify_pin_at(pin: String, now: Now) -> Result<(), AppLockError> {
	check(pin, now).map(|_| ())
}

pub(crate) fn disable(pin: String) -> Result<(), AppLockError> {
	disable_at(pin, Now::read())
}

fn disable_at(pin: String, now: Now) -> Result<(), AppLockError> {
	verify_pin_at(pin, now)?;
	let _slot = attempts();
	let entry =
		entry(ENTRY).map_err(|error| AppLockError::Store(error.to_string()))?;
	match entry.delete_credential() {
		Ok(()) | Err(keyring_core::Error::NoEntry) => Ok(()),
		Err(error) => Err(AppLockError::Store(error.to_string())),
	}
}

pub(crate) fn set_biometrics(
	pin: String,
	enabled: bool,
	available: bool,
) -> Result<(), AppLockError> {
	set_biometrics_at(pin, enabled, available, Now::read())
}

fn set_biometrics_at(
	pin: String,
	enabled: bool,
	available: bool,
	now: Now,
) -> Result<(), AppLockError> {
	if enabled && !available {
		let mut pin = pin;
		pin.zeroize();
		return Err(AppLockError::BiometricsUnavailable);
	}
	let mut pin = consume_pin(pin)?;
	let mut slot = attempts();
	let result = (|| {
		let mut record = attempt(&mut slot, &pin, now)?;
		record.biometrics = enabled;
		save(&record)
	})();
	pin.zeroize();
	result
}

fn stored_status(
	biometrics_available: bool,
) -> Result<AppLockStatus, AppLockError> {
	stored_status_at(biometrics_available, Now::read())
}

fn stored_status_at(
	biometrics_available: bool,
	now: Now,
) -> Result<AppLockStatus, AppLockError> {
	let slot = attempts();
	let record = load()?;
	Ok(AppLockStatus {
		enabled: record.is_some(),
		biometrics: record.as_ref().is_some_and(|record| record.biometrics),
		biometrics_available,
		pin_length: record.as_ref().map_or(PIN_LENGTH, |record| record.digits),
		lockout_seconds: record
			.as_ref()
			.map_or(0, |record| wait_left(record, *slot, now)),
	})
}

async fn device_biometrics(app: &tauri::AppHandle) -> bool {
	#[cfg(target_os = "ios")]
	{
		ios::can_authenticate(app).await
	}
	#[cfg(not(target_os = "ios"))]
	{
		let _ = app;
		false
	}
}

fn privacy_shield(
	window: &tauri::WebviewWindow,
	wait_for_pin_gate: bool,
) -> Result<(), AppLockError> {
	#[cfg(target_os = "ios")]
	crate::native_glass::set_privacy_shield(window, wait_for_pin_gate)
		.map_err(|error| AppLockError::Store(error.to_string()))?;
	#[cfg(not(target_os = "ios"))]
	let _ = (window, wait_for_pin_gate);
	Ok(())
}

#[cfg(target_os = "ios")]
pub(crate) fn archive_pin_state() -> Option<(u64, bool)> {
	use std::sync::atomic::Ordering;
	let revision = ARCHIVE_PIN_REVISION.load(Ordering::SeqCst);
	if revision % 2 != 0 {
		return None;
	}
	let enabled = load().ok()?.is_some();
	(ARCHIVE_PIN_REVISION.load(Ordering::SeqCst) == revision)
		.then_some((revision, enabled))
}

#[cfg(target_os = "ios")]
static ARCHIVE_PIN_REVISION: std::sync::atomic::AtomicU64 =
	std::sync::atomic::AtomicU64::new(2);

fn edit_archive_pin_policy<T>(edit: impl FnOnce() -> T) -> T {
	#[cfg(target_os = "ios")]
	{
		use std::sync::atomic::Ordering;
		static EDIT: std::sync::Mutex<()> = std::sync::Mutex::new(());
		let _lock = EDIT
			.lock()
			.unwrap_or_else(std::sync::PoisonError::into_inner);
		ARCHIVE_PIN_REVISION.fetch_add(1, Ordering::SeqCst);
		let result = edit();
		ARCHIVE_PIN_REVISION.fetch_add(1, Ordering::SeqCst);
		result
	}
	#[cfg(not(target_os = "ios"))]
	edit()
}

#[tauri::command]
pub async fn app_lock_status(
	app: tauri::AppHandle,
	window: tauri::WebviewWindow,
) -> Result<AppLockStatus, AppLockError> {
	let status = stored_status(device_biometrics(&app).await);
	privacy_shield(
		&window,
		status.as_ref().map_or(true, |status| status.enabled),
	)?;
	status
}

#[tauri::command]
pub fn app_lock_set_pin(
	window: tauri::WebviewWindow,
	pin: String,
	current: Option<String>,
) -> Result<(), AppLockError> {
	edit_archive_pin_policy(|| set_pin(pin, current))?;
	privacy_shield(&window, true)
}

#[tauri::command]
pub fn app_lock_verify(
	app: tauri::AppHandle,
	pin: String,
) -> Result<(), AppLockError> {
	#[cfg(target_os = "ios")]
	let attempt = crate::storage::chat_archive_session::begin_verification(&app);
	verify_pin(pin)?;
	#[cfg(target_os = "ios")]
	crate::storage::chat_archive_session::finish_verification(&app, attempt);
	#[cfg(not(target_os = "ios"))]
	let _ = app;
	Ok(())
}

#[tauri::command]
pub fn app_lock_disable(
	window: tauri::WebviewWindow,
	pin: String,
) -> Result<(), AppLockError> {
	edit_archive_pin_policy(|| disable(pin))?;
	privacy_shield(&window, false)
}

#[tauri::command]
pub async fn app_lock_set_biometrics(
	app: tauri::AppHandle,
	pin: String,
	enabled: bool,
) -> Result<(), AppLockError> {
	let available = device_biometrics(&app).await;
	// Turning Face ID / Touch ID on runs one real check first, so iOS asks
	// for the Face ID permission now (not on the next cold start) and a
	// denied or failed check leaves biometrics off instead of saving a
	// setting that can never unlock.
	if enabled && available {
		confirm_biometrics(&app).await?;
	}
	edit_archive_pin_policy(|| set_biometrics(pin, enabled, available))
}

async fn confirm_biometrics(
	app: &tauri::AppHandle,
) -> Result<(), AppLockError> {
	#[cfg(target_os = "ios")]
	{
		if ios::authenticate(app).await? {
			Ok(())
		} else {
			Err(AppLockError::BiometricsFailed)
		}
	}
	#[cfg(not(target_os = "ios"))]
	{
		let _ = app;
		Err(AppLockError::BiometricsUnavailable)
	}
}

#[tauri::command]
pub async fn app_lock_unlock_biometrics(
	app: tauri::AppHandle,
) -> Result<(), AppLockError> {
	let Some(record) = load()? else {
		return Err(AppLockError::NotSet);
	};
	if !record.biometrics {
		return Err(AppLockError::BiometricsUnavailable);
	}
	#[cfg(target_os = "ios")]
	{
		let attempt =
			crate::storage::chat_archive_session::begin_verification(&app);
		if ios::authenticate(&app).await? {
			crate::storage::chat_archive_session::finish_verification(
				&app, attempt,
			);
			Ok(())
		} else {
			Err(AppLockError::BiometricsFailed)
		}
	}
	#[cfg(not(target_os = "ios"))]
	{
		let _ = app;
		Err(AppLockError::BiometricsUnavailable)
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn a_pin_hash_changes_with_the_salt_and_the_rounds() {
		let pin = b"1234";
		let salt = b"salt-one-sixteen";
		assert_ne!(derive(pin, salt, 1), derive(pin, b"salt-two-sixteen", 1));
		assert_ne!(derive(pin, salt, 1), derive(pin, salt, 2));
		assert_eq!(derive(pin, salt, 3), derive(pin, salt, 3));
	}

	#[test]
	fn the_web_tells_pin_failures_apart_by_their_reason() {
		assert_eq!(
			serde_json::to_value(AppLockError::WrongPin).unwrap(),
			serde_json::json!({ "reason": "wrongPin" })
		);
		assert_eq!(
			serde_json::to_value(AppLockError::BiometricsFailed).unwrap(),
			serde_json::json!({ "reason": "biometricsFailed" })
		);
		assert_eq!(
			serde_json::to_value(AppLockError::InvalidPin).unwrap(),
			serde_json::json!({ "reason": "invalidPin" })
		);
		assert_eq!(
			serde_json::to_value(AppLockError::LockedOut(30)).unwrap(),
			serde_json::json!({ "reason": "lockedOut", "detail": 30 })
		);
		assert_eq!(
			serde_json::to_value(AppLockError::Store("locked".into())).unwrap(),
			serde_json::json!({ "reason": "store", "detail": "locked" })
		);
	}

	#[cfg(any(
		target_os = "linux",
		all(target_os = "macos", not(feature = "keychain"))
	))]
	mod keyring {
		use super::*;

		fn with_mock(test: impl FnOnce()) {
			let _guard = crate::storage::test_support::lock();
			*attempts() = None;
			let store = keyring_core::mock::Store::new().unwrap();
			keyring_core::set_default_store(store);
			test();
			keyring_core::unset_default_store();
			*attempts() = None;
		}

		fn stored() -> Record {
			let secret = entry(ENTRY).unwrap().get_secret().unwrap();
			serde_json::from_slice(&secret).unwrap()
		}

		/// A clock `seconds` after a fixed start, on both the wall and the
		/// monotonic clock.
		struct Clock(Instant);

		impl Clock {
			fn new() -> Self {
				Self(Instant::now())
			}

			fn at(&self, seconds: u64) -> Now {
				Now {
					wall: 1_000_000 + seconds,
					mono: self.0 + std::time::Duration::from_secs(seconds),
				}
			}
		}

		fn fail(times: u32, now: Now) {
			for _ in 0..times {
				let _ = verify_pin_at("0000".into(), now);
			}
		}

		#[test]
		fn wrong_pins_start_an_escalating_wait_after_four_tries() {
			with_mock(|| {
				let clock = Clock::new();
				set_pin("1234".into(), None).unwrap();
				for _ in 0..4 {
					assert_eq!(
						verify_pin_at("0000".into(), clock.at(0)),
						Err(AppLockError::WrongPin)
					);
				}
				assert_eq!(
					verify_pin_at("0000".into(), clock.at(0)),
					Err(AppLockError::LockedOut(30))
				);
				// Even the right PIN is not checked during the wait.
				assert_eq!(
					verify_pin_at("1234".into(), clock.at(10)),
					Err(AppLockError::LockedOut(20))
				);
				assert_eq!(stored().failures, 5);
				assert_eq!(
					verify_pin_at("0000".into(), clock.at(30)),
					Err(AppLockError::LockedOut(60))
				);
				assert_eq!(
					verify_pin_at("0000".into(), clock.at(90)),
					Err(AppLockError::LockedOut(300))
				);
				assert_eq!(
					stored_status_at(false, clock.at(90))
						.unwrap()
						.lockout_seconds,
					300
				);
			});
		}

		#[test]
		fn the_right_pin_after_the_wait_clears_the_count() {
			with_mock(|| {
				let clock = Clock::new();
				set_pin("1234".into(), None).unwrap();
				fail(5, clock.at(0));
				verify_pin_at("1234".into(), clock.at(30)).unwrap();
				let record = stored();
				assert_eq!((record.failures, record.last_failure), (0, 0));
				assert_eq!(
					stored_status_at(false, clock.at(30))
						.unwrap()
						.lockout_seconds,
					0
				);
				// The four free tries are back.
				for _ in 0..4 {
					assert_eq!(
						verify_pin_at("0000".into(), clock.at(31)),
						Err(AppLockError::WrongPin)
					);
				}
			});
		}

		#[test]
		fn restarting_the_app_keeps_the_wait() {
			with_mock(|| {
				let clock = Clock::new();
				set_pin("1234".into(), None).unwrap();
				fail(5, clock.at(0));
				// A new process has no monotonic stamp; the Keychain record
				// still carries the count and the time.
				*attempts() = None;
				assert_eq!(
					verify_pin_at("1234".into(), clock.at(5)),
					Err(AppLockError::LockedOut(25))
				);
				assert_eq!(
					stored_status_at(false, clock.at(5))
						.unwrap()
						.lockout_seconds,
					25
				);
			});
		}

		#[test]
		fn changing_the_clock_does_not_skip_the_wait() {
			with_mock(|| {
				let clock = Clock::new();
				set_pin("1234".into(), None).unwrap();
				fail(5, clock.at(100));
				let mut back = clock.at(101);
				back.wall = 0;
				assert_eq!(
					verify_pin_at("1234".into(), back),
					Err(AppLockError::LockedOut(30))
				);
				let mut ahead = clock.at(101);
				ahead.wall += 86_400;
				assert_eq!(
					verify_pin_at("1234".into(), ahead),
					Err(AppLockError::LockedOut(29))
				);
			});
		}

		#[test]
		fn changing_disabling_and_biometrics_share_the_same_count() {
			with_mock(|| {
				let clock = Clock::new();
				set_pin("1234".into(), None).unwrap();
				fail(2, clock.at(0));
				assert_eq!(
					set_pin_at("5678".into(), Some("0000".into()), clock.at(0)),
					Err(AppLockError::WrongPin)
				);
				assert_eq!(
					disable_at("0000".into(), clock.at(0)),
					Err(AppLockError::WrongPin)
				);
				assert_eq!(
					set_biometrics_at("0000".into(), true, true, clock.at(0)),
					Err(AppLockError::LockedOut(30))
				);
				assert_eq!(
					disable_at("1234".into(), clock.at(1)),
					Err(AppLockError::LockedOut(29))
				);
				assert_eq!(
					set_pin_at("5678".into(), Some("1234".into()), clock.at(1)),
					Err(AppLockError::LockedOut(29))
				);
				assert!(stored_status_at(false, clock.at(1)).unwrap().enabled);
			});
		}

		#[test]
		fn a_six_digit_pin_works_and_four_digit_pins_still_do() {
			with_mock(|| {
				let clock = Clock::new();
				set_pin("1234".into(), None).unwrap();
				assert_eq!(
					stored_status_at(false, clock.at(0)).unwrap().pin_length,
					4
				);
				set_pin_at("123456".into(), Some("1234".into()), clock.at(0))
					.unwrap();
				assert_eq!(
					stored_status_at(false, clock.at(0)).unwrap().pin_length,
					6
				);
				verify_pin_at("123456".into(), clock.at(0)).unwrap();
				assert_eq!(
					verify_pin_at("1234".into(), clock.at(0)),
					Err(AppLockError::WrongPin)
				);
				assert_eq!(
					verify_pin_at("12345".into(), clock.at(0)),
					Err(AppLockError::InvalidPin)
				);
				set_pin_at("4321".into(), Some("123456".into()), clock.at(0))
					.unwrap();
				assert_eq!(stored().digits, 4);
			});
		}

		#[test]
		fn a_record_saved_before_lockout_existed_still_unlocks_and_is_upgraded()
		{
			with_mock(|| {
				let salt = b"salt-one-sixteen";
				let legacy = serde_json::json!({
					"v": 1,
					"salt": STANDARD.encode(salt),
					"hash": STANDARD.encode(derive(b"2468", salt, 10_000)),
					"iterations": 10_000,
					"biometrics": true,
				});
				entry(ENTRY)
					.unwrap()
					.set_secret(&serde_json::to_vec(&legacy).unwrap())
					.unwrap();
				let status = stored_status(true).unwrap();
				assert_eq!((status.pin_length, status.lockout_seconds), (4, 0));
				verify_pin("2468".into()).unwrap();
				let record = stored();
				assert_eq!(record.iterations, ITERATIONS);
				assert_ne!(record.salt, STANDARD.encode(salt));
				assert!(record.biometrics);
				verify_pin("2468".into()).unwrap();
			});
		}

		#[test]
		fn the_pin_is_hashed_in_the_keystore_and_never_kept_as_text() {
			with_mock(|| {
				set_pin("1234".into(), None).unwrap();
				let secret = entry(ENTRY).unwrap().get_secret().unwrap();
				let text = String::from_utf8_lossy(&secret);
				assert!(!text.contains("\"pin\""));
				let record: Record = serde_json::from_slice(&secret).unwrap();
				assert_eq!(record.v, VERSION);
				assert_ne!(record.hash, "1234");
				assert!(record.salt.len() > PIN_LENGTH);
				assert!(!record.biometrics);
				verify_pin("1234".into()).unwrap();
				assert_eq!(
					verify_pin("1235".into()),
					Err(AppLockError::WrongPin)
				);
				assert_eq!(
					verify_pin("12".into()),
					Err(AppLockError::InvalidPin)
				);
				assert_eq!(
					verify_pin("123a".into()),
					Err(AppLockError::InvalidPin)
				);
			});
		}

		#[test]
		fn changing_or_clearing_the_pin_needs_the_current_one() {
			with_mock(|| {
				set_pin("1234".into(), None).unwrap();
				assert_eq!(
					set_pin("5678".into(), None),
					Err(AppLockError::WrongPin)
				);
				assert_eq!(
					set_pin("5678".into(), Some("0000".into())),
					Err(AppLockError::WrongPin)
				);
				set_pin("5678".into(), Some("1234".into())).unwrap();
				assert_eq!(
					verify_pin("1234".into()),
					Err(AppLockError::WrongPin)
				);
				verify_pin("5678".into()).unwrap();
				assert_eq!(disable("1234".into()), Err(AppLockError::WrongPin));
				disable("5678".into()).unwrap();
				assert_eq!(
					verify_pin("5678".into()),
					Err(AppLockError::NotSet)
				);
				assert!(!stored_status(false).unwrap().enabled);
			});
		}

		#[test]
		fn biometrics_stay_off_until_the_current_pin_turns_them_on() {
			with_mock(|| {
				assert_eq!(
					set_biometrics("1234".into(), true, true),
					Err(AppLockError::NotSet)
				);
				set_pin("1234".into(), None).unwrap();
				assert_eq!(
					set_biometrics("1234".into(), true, false),
					Err(AppLockError::BiometricsUnavailable)
				);
				assert_eq!(
					set_biometrics("0000".into(), true, true),
					Err(AppLockError::WrongPin)
				);
				set_biometrics("1234".into(), true, true).unwrap();
				let status = stored_status(true).unwrap();
				assert!(
					status.enabled
						&& status.biometrics
						&& status.biometrics_available
				);
				set_pin("9999".into(), Some("1234".into())).unwrap();
				assert!(stored_status(true).unwrap().biometrics);
				set_biometrics("9999".into(), false, true).unwrap();
				assert!(!stored_status(true).unwrap().biometrics);
			});
		}
	}
}
