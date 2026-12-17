use std::{ffi::c_void, sync::LazyLock};

use tauri::AppHandle;
use tokio::sync::{oneshot, Mutex};

use super::{DisguiseError, Preset, ORIGINAL};

pub(super) const INDEX: &str = "night-index";
pub(super) static PRESETS: LazyLock<[Preset; 1]> = LazyLock::new(|| {
	[Preset {
		id: INDEX.into(),
		name: "Night Index".into(),
	}]
});

extern "C" {
	fn og_alternate_icon_status() -> i32;
	fn og_alternate_icon_select(
		alternate: bool,
		context: *mut c_void,
		done: extern "C" fn(*mut c_void, bool),
	);
}

pub(super) async fn current(
	app: &AppHandle,
) -> Result<(bool, String), DisguiseError> {
	let (sender, receiver) = oneshot::channel();
	app.run_on_main_thread(move || {
		let _ = sender.send(unsafe { og_alternate_icon_status() });
	})?;
	match receiver.await {
		Ok(status) => Ok((
			status >= 0,
			if status == 1 { INDEX } else { ORIGINAL }.into(),
		)),
		Err(_) => Err(DisguiseError::new("Could not read the iPhone app icon")),
	}
}

pub(super) async fn select(
	app: &AppHandle,
	id: &str,
) -> Result<(), DisguiseError> {
	static SWITCH: Mutex<()> = Mutex::const_new(());
	let _switch = SWITCH.lock().await;
	extern "C" fn completed(context: *mut c_void, success: bool) {
		let sender =
			unsafe { Box::from_raw(context.cast::<oneshot::Sender<bool>>()) };
		let _ = sender.send(success);
	}
	let alternate = id == INDEX;
	let (sender, receiver) = oneshot::channel();
	app.run_on_main_thread(move || {
		let context = Box::into_raw(Box::new(sender)).cast::<c_void>();
		unsafe { og_alternate_icon_select(alternate, context, completed) };
	})?;
	if matches!(receiver.await, Ok(true)) {
		Ok(())
	} else {
		Err(DisguiseError::new("iOS could not change the app icon"))
	}
}
