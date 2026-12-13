use std::ffi::{c_char, c_void, CString};
use std::time::Duration;
use tauri::WebviewWindow;

extern "C" {
	fn og_set_privacy_shield(webview: *mut c_void, enabled: bool);
	fn og_set_glass_dock(webview: *mut c_void, json: *const c_char) -> bool;
}

#[tauri::command]
pub async fn set_native_glass_dock(
	window: WebviewWindow,
	payload: Option<serde_json::Value>,
) -> bool {
	if window.label() != crate::MAIN_WINDOW_LABEL {
		return false;
	}
	let json = payload.and_then(|value| CString::new(value.to_string()).ok());
	let (sender, receiver) = tokio::sync::oneshot::channel();
	if window
		.with_webview(move |webview| {
			let ptr = json
				.as_ref()
				.map_or(std::ptr::null(), |value| value.as_ptr());
			let visible = unsafe {
				og_set_glass_dock(webview.inner().cast::<c_void>(), ptr)
			};
			let _ = sender.send(visible);
		})
		.is_err()
	{
		return false;
	}
	tokio::time::timeout(Duration::from_millis(800), receiver)
		.await
		.ok()
		.and_then(Result::ok)
		.unwrap_or(false)
}

pub(crate) fn set_privacy_shield(
	window: &WebviewWindow,
	enabled: bool,
) -> tauri::Result<()> {
	if window.label() != crate::MAIN_WINDOW_LABEL {
		return Ok(());
	}
	window.with_webview(move |webview| unsafe {
		og_set_privacy_shield(webview.inner().cast::<c_void>(), enabled);
	})
}
