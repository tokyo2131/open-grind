use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use zeroize::Zeroize;

use crate::storage::{entry, APP_LOCK_ACCOUNT as ENTRY};

#[cfg(target_os = "ios")]
mod ios;

pub(crate) const PIN_LENGTH: usize = 4;
const ITERATIONS: u32 = 10_000;
const VERSION: u8 = 1;

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", tag = "reason", content = "detail")]
pub enum AppLockError {
	InvalidPin,
	WrongPin,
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
}

#[derive(Debug, Serialize, Deserialize)]
struct Record {
	v: u8,
	salt: String,
	hash: String,
	iterations: u32,
	biometrics: bool,
}

fn consume_pin(mut pin: String) -> Result<Vec<u8>, AppLockError> {
	let valid = pin.len() == PIN_LENGTH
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
	})
}

pub(crate) fn set_pin(
	pin: String,
	current: Option<String>,
) -> Result<(), AppLockError> {
	let mut pin = consume_pin(pin)?;
	let result = (|| {
		let existing = load()?;
		let biometrics = if let Some(existing) = &existing {
			let mut current =
				consume_pin(current.ok_or(AppLockError::WrongPin)?)?;
			let matches = matches(existing, &current)?;
			current.zeroize();
			if !matches {
				return Err(AppLockError::WrongPin);
			}
			existing.biometrics
		} else if current.is_some() {
			return Err(AppLockError::WrongPin);
		} else {
			false
		};
		save(&fresh(&pin, biometrics)?)
	})();
	pin.zeroize();
	result
}

pub(crate) fn verify_pin(pin: String) -> Result<(), AppLockError> {
	let mut pin = consume_pin(pin)?;
	let result = (|| {
		let Some(record) = load()? else {
			return Err(AppLockError::NotSet);
		};
		if matches(&record, &pin)? {
			Ok(())
		} else {
			Err(AppLockError::WrongPin)
		}
	})();
	pin.zeroize();
	result
}

pub(crate) fn disable(pin: String) -> Result<(), AppLockError> {
	verify_pin(pin)?;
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
	if enabled && !available {
		let mut pin = pin;
		pin.zeroize();
		return Err(AppLockError::BiometricsUnavailable);
	}
	let mut pin = consume_pin(pin)?;
	let result = (|| {
		let Some(mut record) = load()? else {
			return Err(AppLockError::NotSet);
		};
		if !matches(&record, &pin)? {
			return Err(AppLockError::WrongPin);
		}
		record.biometrics = enabled;
		save(&record)
	})();
	pin.zeroize();
	result
}

fn stored_status(
	biometrics_available: bool,
) -> Result<AppLockStatus, AppLockError> {
	let record = load()?;
	Ok(AppLockStatus {
		enabled: record.is_some(),
		biometrics: record.is_some_and(|record| record.biometrics),
		biometrics_available,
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
	enabled: bool,
) -> Result<(), AppLockError> {
	#[cfg(target_os = "ios")]
	crate::native_glass::set_privacy_shield(window, enabled)
		.map_err(|error| AppLockError::Store(error.to_string()))?;
	#[cfg(not(target_os = "ios"))]
	let _ = (window, enabled);
	Ok(())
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
	set_pin(pin, current)?;
	privacy_shield(&window, true)
}

#[tauri::command]
pub fn app_lock_verify(pin: String) -> Result<(), AppLockError> {
	verify_pin(pin)
}

#[tauri::command]
pub fn app_lock_disable(
	window: tauri::WebviewWindow,
	pin: String,
) -> Result<(), AppLockError> {
	disable(pin)?;
	privacy_shield(&window, false)
}

#[tauri::command]
pub async fn app_lock_set_biometrics(
	app: tauri::AppHandle,
	pin: String,
	enabled: bool,
) -> Result<(), AppLockError> {
	let available = device_biometrics(&app).await;
	set_biometrics(pin, enabled, available)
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
		if ios::authenticate(&app).await? {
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
			let store = keyring_core::mock::Store::new().unwrap();
			keyring_core::set_default_store(store);
			test();
			keyring_core::unset_default_store();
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
