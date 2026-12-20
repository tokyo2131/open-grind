#[cfg(target_os = "ios")]
use std::sync::OnceLock;

#[cfg(target_os = "ios")]
use objc2_foundation::NSBundle;
use serde::Serialize;

#[cfg_attr(not(any(target_os = "ios", test)), allow(dead_code))]
pub const BUILT_BUNDLE_IDENTIFIER: &str = env!("OPEN_GRIND_BUNDLE_ID");

#[cfg_attr(not(any(target_os = "ios", test)), allow(dead_code))]
pub const NIGHTGILT_BUNDLE_IDENTIFIER: &str =
	"dev.estopia.free-grind.v7ZC5GS4A6N";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum IosDelivery {
	Direct,
	Helper,
}

#[cfg_attr(not(any(target_os = "ios", test)), allow(dead_code))]
pub fn ios_delivery(bundle_identifier: Option<&str>) -> Option<IosDelivery> {
	if bundle_identifier? == BUILT_BUNDLE_IDENTIFIER {
		Some(IosDelivery::Direct)
	} else {
		Some(IosDelivery::Helper)
	}
}

#[cfg(any(target_os = "ios", test))]
fn ios_delivery_with_relay(
	bundle_identifier: Option<&str>,
	independent_relay_configured: bool,
) -> Option<IosDelivery> {
	if bundle_identifier == Some(NIGHTGILT_BUNDLE_IDENTIFIER)
		&& independent_relay_configured
	{
		return Some(IosDelivery::Direct);
	}
	ios_delivery(bundle_identifier)
}

#[cfg(target_os = "ios")]
pub fn this_build() -> Option<IosDelivery> {
	static DELIVERY: OnceLock<Option<IosDelivery>> = OnceLock::new();
	*DELIVERY.get_or_init(|| {
		if cfg!(demo) {
			return None;
		}
		let bundle_identifier = NSBundle::mainBundle()
			.bundleIdentifier()
			.map(|identifier| identifier.to_string());
		ios_delivery_with_relay(
			bundle_identifier.as_deref(),
			crate::push_server::nightgilt_server().is_some(),
		)
	})
}

#[cfg(test)]
mod tests {
	use super::*;

	const TAURI_IOS_CONF: &str = include_str!("../../../tauri.ios.conf.json");

	#[test]
	fn the_registered_bundle_identifier_is_the_one_the_ios_build_signs() {
		const REGISTERED_BUNDLE_IDENTIFIER: &str =
			"dev.estopia.free-grind.v7ZC5GS4A6N";

		let conf: serde_json::Value =
			serde_json::from_str(TAURI_IOS_CONF).unwrap();

		assert_eq!(conf["identifier"], REGISTERED_BUNDLE_IDENTIFIER);
		assert_eq!(conf["identifier"], BUILT_BUNDLE_IDENTIFIER);
	}

	#[test]
	fn the_built_bundle_delivers_directly_and_a_resigned_one_through_the_helper(
	) {
		assert_eq!(
			ios_delivery(Some(BUILT_BUNDLE_IDENTIFIER)),
			Some(IosDelivery::Direct)
		);
		let resigned = format!("{BUILT_BUNDLE_IDENTIFIER}.ABCDE12345");
		for other in ["com.example.opengrind", resigned.as_str()] {
			assert_eq!(ios_delivery(Some(other)), Some(IosDelivery::Helper));
		}
		assert_eq!(ios_delivery(None), None);
	}

	#[test]
	fn only_the_registered_nightgilt_bundle_can_use_its_independent_relay() {
		assert_eq!(
			ios_delivery_with_relay(Some(NIGHTGILT_BUNDLE_IDENTIFIER), true),
			Some(IosDelivery::Direct)
		);
		assert_eq!(
			ios_delivery_with_relay(Some(NIGHTGILT_BUNDLE_IDENTIFIER), false),
			ios_delivery(Some(NIGHTGILT_BUNDLE_IDENTIFIER)),
		);
		assert_eq!(
			ios_delivery_with_relay(Some("org.opengrind.app.sideload"), true),
			Some(IosDelivery::Helper)
		);
		assert_eq!(ios_delivery_with_relay(None, true), None);
	}

	#[test]
	fn the_app_group_follows_the_built_bundle_identifier() {
		assert_eq!(
			push_store::APP_GROUP,
			format!("group.{BUILT_BUNDLE_IDENTIFIER}")
		);
	}

	#[test]
	fn the_frontend_reads_each_delivery_by_its_camel_case_name() {
		assert_eq!(
			serde_json::to_value(IosDelivery::Direct).unwrap(),
			"direct"
		);
		assert_eq!(
			serde_json::to_value(IosDelivery::Helper).unwrap(),
			"helper"
		);
	}
}
