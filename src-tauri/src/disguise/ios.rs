use std::sync::{Mutex, PoisonError};

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::Bool;
use objc2::{msg_send, MainThreadMarker};
use objc2_foundation::{NSError, NSString};
use objc2_ui_kit::UIApplication;
use tauri::AppHandle;
use tokio::sync::oneshot;

use super::{alternate_icon_name, current_id, DisguiseError};

fn take<T>(slot: &Mutex<Option<T>>) -> Option<T> {
	slot.lock().unwrap_or_else(PoisonError::into_inner).take()
}

fn dispatch<T: Send + 'static>(
	app: &AppHandle,
	work: impl FnOnce(MainThreadMarker) -> T + Send + 'static,
) -> Result<oneshot::Receiver<T>, DisguiseError> {
	let (sender, answer) = oneshot::channel();
	app.run_on_main_thread(move || {
		if let Some(marker) = MainThreadMarker::new() {
			let _ = sender.send(work(marker));
		}
	})?;
	Ok(answer)
}

pub(super) async fn current(app: &AppHandle) -> Result<String, DisguiseError> {
	let answer = dispatch(app, |marker| {
		let application = UIApplication::sharedApplication(marker);
		let name: Option<Retained<NSString>> =
			unsafe { msg_send![&*application, alternateIconName] };
		current_id(name.as_deref().map(|name| name.to_string()).as_deref())
	})?;
	answer
		.await
		.map_err(|_| DisguiseError::new("the icon read was dropped"))
}

pub(super) async fn select(
	app: &AppHandle,
	id: &str,
) -> Result<(), DisguiseError> {
	let icon = alternate_icon_name(id).map(str::to_owned);
	let (sender, answer) = oneshot::channel();
	let sender = Mutex::new(Some(sender));
	app.run_on_main_thread(move || {
		let Some(marker) = MainThreadMarker::new() else {
			if let Some(sender) = take(&sender) {
				let _ = sender.send(Err(DisguiseError::new(
					"the icon change left the main thread",
				)));
			}
			return;
		};
		let application = UIApplication::sharedApplication(marker);
		let supports: Bool =
			unsafe { msg_send![&*application, supportsAlternateIcons] };
		if !supports.as_bool() {
			if let Some(sender) = take(&sender) {
				let _ = sender.send(Err(DisguiseError::new(
					"this iOS build cannot switch icons",
				)));
			}
			return;
		}
		let completion = RcBlock::new(move |error: *mut NSError| {
			let result = if error.is_null() {
				Ok(())
			} else {
				let message = unsafe { error.as_ref() }
					.map(|error| error.localizedDescription().to_string())
					.unwrap_or_else(|| "iOS refused to change the icon".into());
				Err(DisguiseError::new(message))
			};
			if let Some(sender) = take(&sender) {
				let _ = sender.send(result);
			}
		});
		let name = icon.as_deref().map(NSString::from_str);
		let _: () = unsafe {
			msg_send![
				&*application,
				setAlternateIconName: name.as_deref(),
				completionHandler: &*completion
			]
		};
	})?;
	answer
		.await
		.map_err(|_| DisguiseError::new("iOS dropped the icon change"))?
}
