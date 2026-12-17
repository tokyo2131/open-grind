use objc2::rc::autoreleasepool;
use objc2_foundation::{ns_string, NSBundle, NSString};

#[tauri::command]
pub fn ios_release_version() -> Option<String> {
	autoreleasepool(|_| {
		let installed = NSBundle::mainBundle()
			.objectForInfoDictionaryKey(ns_string!(
				"CFBundleShortVersionString"
			))?
			.downcast::<NSString>()
			.ok()?;
		Some(installed.to_string())
	})
}
