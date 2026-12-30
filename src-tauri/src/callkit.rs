use std::ffi::{c_char, CStr, CString};

use tauri::WebviewWindow;

extern "C" {
	fn og_callkit_report_incoming(
		uuid: *const c_char,
		handle: *const c_char,
		video: bool,
	) -> bool;
	fn og_callkit_start_outgoing(
		uuid: *const c_char,
		handle: *const c_char,
		video: bool,
	) -> bool;
	fn og_callkit_end(uuid: *const c_char) -> bool;
	fn og_callkit_take_action() -> *const c_char;
}

fn cstring(value: &str) -> Result<CString, String> {
	CString::new(value).map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn callkit_report_incoming(
	window: WebviewWindow,
	uuid: String,
	handle: String,
	video: bool,
) -> Result<bool, String> {
	if window.label() != crate::MAIN_WINDOW_LABEL {
		return Ok(false);
	}
	let uuid = cstring(&uuid)?;
	let handle = cstring(&handle)?;
	let (sender, receiver) = tokio::sync::oneshot::channel();
	window
		.with_webview(move |_| {
			let ok = unsafe {
				og_callkit_report_incoming(
					uuid.as_ptr(),
					handle.as_ptr(),
					video,
				)
			};
			let _ = sender.send(ok);
		})
		.map_err(|err| err.to_string())?;
	receiver.await.map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn callkit_start_outgoing(
	window: WebviewWindow,
	uuid: String,
	handle: String,
	video: bool,
) -> Result<bool, String> {
	if window.label() != crate::MAIN_WINDOW_LABEL {
		return Ok(false);
	}
	let uuid = cstring(&uuid)?;
	let handle = cstring(&handle)?;
	let (sender, receiver) = tokio::sync::oneshot::channel();
	window
		.with_webview(move |_| {
			let ok = unsafe {
				og_callkit_start_outgoing(uuid.as_ptr(), handle.as_ptr(), video)
			};
			let _ = sender.send(ok);
		})
		.map_err(|err| err.to_string())?;
	receiver.await.map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn callkit_end(
	window: WebviewWindow,
	uuid: Option<String>,
) -> Result<bool, String> {
	if window.label() != crate::MAIN_WINDOW_LABEL {
		return Ok(false);
	}
	let uuid = uuid.map(|value| cstring(&value)).transpose()?;
	let (sender, receiver) = tokio::sync::oneshot::channel();
	window
		.with_webview(move |_| {
			let ptr = uuid
				.as_ref()
				.map_or(std::ptr::null(), |value| value.as_ptr());
			let ok = unsafe { og_callkit_end(ptr) };
			let _ = sender.send(ok);
		})
		.map_err(|err| err.to_string())?;
	receiver.await.map_err(|err| err.to_string())
}

#[tauri::command]
pub fn callkit_take_action() -> Result<Option<String>, String> {
	let ptr = unsafe { og_callkit_take_action() };
	if ptr.is_null() {
		return Ok(None);
	}
	let action = unsafe { CStr::from_ptr(ptr) }
		.to_str()
		.map_err(|err| err.to_string())?
		.to_owned();
	if action.is_empty() {
		Ok(None)
	} else {
		Ok(Some(action))
	}
}
