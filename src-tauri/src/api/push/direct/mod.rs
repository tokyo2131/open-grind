mod flow;
#[cfg(target_os = "ios")]
mod ios;
#[cfg(test)]
mod test_support;
mod user_delivery;

#[cfg(target_os = "ios")]
pub(super) fn private_diagnostic_available() -> bool {
	ios::private_diagnostic_available()
}

#[cfg(target_os = "ios")]
pub(super) async fn private_diagnostic(
	window: tauri::WebviewWindow,
) -> Result<(), String> {
	ios::private_diagnostic(window).await
}

#[cfg(target_os = "ios")]
pub use ios::{
	categories, dismiss_conversation, fast_source, install, mode,
	notification_permission, notifications_enabled, open_notification_settings,
	presentation, refreshed, relay_cancel, relay_drop_orphans, relay_enable,
	relay_forget, relay_maintain, relay_register, relay_status,
	relay_unregister, release_account, request_notification_permission,
	set_category, set_fast_source, set_mode, set_notifications_enabled,
	shown_conversations, tapped,
};

#[cfg(target_os = "ios")]
pub use ios::delivered_notification_count;
