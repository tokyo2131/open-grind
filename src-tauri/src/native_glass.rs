use std::ffi::{c_char, c_void, CString};
use std::time::Duration;
use tauri::WebviewWindow;

extern "C" {
	fn og_set_privacy_shield(webview: *mut c_void, wait_for_pin_gate: bool);
	fn og_set_glass_dock(webview: *mut c_void, json: *const c_char) -> bool;
}

#[tauri::command]
pub async fn set_native_glass_dock(
	window: WebviewWindow,
	payload: Option<serde_json::Value>,
) -> Result<bool, String> {
	if window.label() != crate::MAIN_WINDOW_LABEL {
		return Ok(false);
	}
	let is_hide = payload
		.as_ref()
		.is_none_or(|value| value.get("hideToken").is_some());
	let json = payload.and_then(|value| CString::new(value.to_string()).ok());
	let (sender, receiver) = tokio::sync::oneshot::channel();
	window
		.with_webview(move |webview| {
			// Don't paint a queued show after the caller has timed out.
			if !is_hide && sender.is_closed() {
				return;
			}
			let ptr = json
				.as_ref()
				.map_or(std::ptr::null(), |value| value.as_ptr());
			let visible = unsafe {
				og_set_glass_dock(webview.inner().cast::<c_void>(), ptr)
			};
			let _ = sender.send(visible);
		})
		.map_err(|err| err.to_string())?;
	tokio::time::timeout(Duration::from_millis(800), receiver)
		.await
		.map_err(|err| err.to_string())?
		.map_err(|err| err.to_string())
}

pub(crate) fn set_privacy_shield(
	window: &WebviewWindow,
	wait_for_pin_gate: bool,
) -> tauri::Result<()> {
	if window.label() != crate::MAIN_WINDOW_LABEL {
		return Ok(());
	}
	window.with_webview(move |webview| unsafe {
		og_set_privacy_shield(
			webview.inner().cast::<c_void>(),
			wait_for_pin_gate,
		);
	})
}

#[tauri::command]
pub async fn native_system_text_scale(
	window: WebviewWindow,
) -> Result<f64, String> {
	extern "C" {
		fn og_system_text_scale(webview: *mut c_void) -> f64;
	}
	if window.label() != crate::MAIN_WINDOW_LABEL {
		return Err("Unsupported window".into());
	}
	let (sender, receiver) = tokio::sync::oneshot::channel();
	window
		.with_webview(move |webview| {
			let scale = unsafe {
				og_system_text_scale(webview.inner().cast::<c_void>())
			};
			let _ = sender.send(scale);
		})
		.map_err(|err| err.to_string())?;
	let scale = tokio::time::timeout(Duration::from_millis(800), receiver)
		.await
		.map_err(|err| err.to_string())?
		.map_err(|err| err.to_string())?;
	if scale.is_finite() && (0.5..=4.0).contains(&scale) {
		Ok(scale)
	} else {
		Err("Invalid system text scale".into())
	}
}
