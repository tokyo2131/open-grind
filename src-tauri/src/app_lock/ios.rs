use std::sync::{Mutex, PoisonError};

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, Bool, NSObject};
use objc2::{msg_send, MainThreadMarker};
use objc2_foundation::{NSError, NSString};
use tauri::AppHandle;
use tokio::sync::oneshot;

use super::AppLockError;

#[link(name = "LocalAuthentication", kind = "framework")]
extern "C" {}

const BIOMETRICS: isize = 1;

fn take<T>(slot: &Mutex<Option<T>>) -> Option<T> {
	slot.lock().unwrap_or_else(PoisonError::into_inner).take()
}

fn context() -> Option<Retained<NSObject>> {
	let class = AnyClass::get(c"LAContext")?;
	Some(unsafe { msg_send![class, new] })
}

fn can_evaluate(context: &NSObject) -> bool {
	let mut error: *mut NSError = std::ptr::null_mut();
	let allowed: Bool = unsafe {
		msg_send![context, canEvaluatePolicy: BIOMETRICS, error: &mut error]
	};
	allowed.as_bool()
}

pub(super) async fn can_authenticate(app: &AppHandle) -> bool {
	let (sender, answer) = oneshot::channel();
	let dispatched = app.run_on_main_thread(move || {
		let allowed = context().is_some_and(|context| can_evaluate(&context));
		let _ = sender.send(allowed);
	});
	if dispatched.is_err() {
		return false;
	}
	answer.await.unwrap_or(false)
}

pub(super) async fn authenticate(
	app: &AppHandle,
) -> Result<bool, AppLockError> {
	let (sender, answer) = oneshot::channel();
	let sender = Mutex::new(Some(sender));
	app.run_on_main_thread(move || {
		let Some(_marker) = MainThreadMarker::new() else {
			if let Some(sender) = take(&sender) {
				let _ = sender.send(Err(AppLockError::Store(
					"biometrics left the main thread".into(),
				)));
			}
			return;
		};
		let Some(context) = context() else {
			if let Some(sender) = take(&sender) {
				let _ = sender.send(Err(AppLockError::BiometricsUnavailable));
			}
			return;
		};
		if !can_evaluate(&context) {
			if let Some(sender) = take(&sender) {
				let _ = sender.send(Err(AppLockError::BiometricsUnavailable));
			}
			return;
		}
		let held = context.clone();
		let reply = RcBlock::new(move |success: Bool, _error: *mut NSError| {
			let _held = &held;
			if let Some(sender) = take(&sender) {
				let _ = sender.send(Ok(success.as_bool()));
			}
		});
		let reason = NSString::from_str("Unlock Open Grind");
		let _: () = unsafe {
			msg_send![
				&*context,
				evaluatePolicy: BIOMETRICS,
				localizedReason: &*reason,
				reply: &*reply
			]
		};
	})
	.map_err(|error| AppLockError::Store(error.to_string()))?;
	answer.await.map_err(|_| {
		AppLockError::Store("Face ID or Touch ID was dropped".into())
	})?
}
