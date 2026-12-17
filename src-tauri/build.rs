use std::path::Path;
use std::process::Command;

#[path = "build_disguise.rs"]
mod disguise;

const EXTENSION_SOURCE: &str = "webkit-extension/ogmedia.c";
const EXTENSION_OUTPUT: &str = "gen/webkit-extensions/libogmedia.so";
const EXTENSION_LIBRARIES: [&str; 4] = [
	"webkit2gtk-web-extension-4.1",
	"gstreamer-1.0",
	"gstreamer-base-1.0",
	"gio-unix-2.0",
];

fn main() {
	declare_demo_build();
	println!("cargo:rerun-if-env-changed=NIGHTGILT_PRIVATE_PUSH_TEST");
	for name in [
		"NIGHTGILT_PUSH_REQUIRED",
		"NIGHTGILT_PUSH_URL",
		"NIGHTGILT_PUSH_RELAY_KEY",
		"NIGHTGILT_PUSH_VAPID_KEY",
	] {
		println!("cargo:rerun-if-env-changed={name}");
	}
	let target_os =
		std::env::var("CARGO_CFG_TARGET_OS").expect("cargo sets the target OS");
	disguise::generate(
		Path::new(
			&std::env::var("CARGO_MANIFEST_DIR").expect("a manifest dir"),
		),
		Path::new(&std::env::var("OUT_DIR").expect("an output dir")),
		&target_os,
	);
	if target_os == "linux" {
		build_webkit_extension();
	}
	if target_os == "ios" {
		for name in [
			"TAURI_NIGHTGILT_PUSH_REQUIRED",
			"TAURI_NIGHTGILT_PUSH_PUBLIC_ORIGIN",
			"TAURI_NIGHTGILT_PUSH_RELAY_PUBLIC_POINT",
			"TAURI_NIGHTGILT_PUSH_VAPID_PUBLIC_POINT",
		] {
			println!("cargo:rerun-if-env-changed={name}");
		}
		if std::env::var("TAURI_NIGHTGILT_PUSH_REQUIRED").as_deref() == Ok("1")
		{
			for name in [
				"TAURI_NIGHTGILT_PUSH_PUBLIC_ORIGIN",
				"TAURI_NIGHTGILT_PUSH_RELAY_PUBLIC_POINT",
				"TAURI_NIGHTGILT_PUSH_VAPID_PUBLIC_POINT",
			] {
				assert!(
					std::env::var(name).is_ok_and(|value| !value.is_empty()),
					"Independent relay public configuration missing in native build: {name}"
				);
			}
			println!("cargo:warning=Independent relay public configuration reached the iOS Rust build");
		}
		println!("cargo:rerun-if-changed=native/glass_dock.m");
		println!("cargo:rerun-if-changed=native/relay_access.m");
		println!("cargo:rerun-if-changed=native/alternate_icon.m");
		cc::Build::new()
			.file("native/glass_dock.m")
			.file("native/relay_access.m")
			.file("native/alternate_icon.m")
			.flag("-fobjc-arc")
			.compile("og_glass_dock");
		println!("cargo:rustc-link-lib=framework=CoreGraphics");
		println!("cargo:rustc-link-lib=framework=UIKit");
		println!("cargo:rustc-link-lib=framework=WebKit");
		println!("cargo:rustc-link-lib=framework=Security");
	}
	tauri_build::build()
}

fn declare_demo_build() {
	println!("cargo:rustc-check-cfg=cfg(demo)");
	println!("cargo:rerun-if-env-changed=OPEN_GRIND_DEMO");
	let from_env = std::env::var("OPEN_GRIND_DEMO").as_deref() == Ok("1");
	let from_feature = std::env::var_os("CARGO_FEATURE_DEMO").is_some();
	if from_env || from_feature {
		println!("cargo:rustc-cfg=demo");
	}
}

fn build_webkit_extension() {
	println!("cargo:rerun-if-changed={EXTENSION_SOURCE}");
	let pkg_config =
		std::env::var("PKG_CONFIG").unwrap_or_else(|_| "pkg-config".to_owned());
	let flags = Command::new(pkg_config)
		.args(["--cflags", "--libs"])
		.args(EXTENSION_LIBRARIES)
		.output()
		.expect("run pkg-config");
	assert!(
		flags.status.success(),
		"pkg-config cannot find {EXTENSION_LIBRARIES:?}: {}",
		String::from_utf8_lossy(&flags.stderr)
	);
	std::fs::create_dir_all("gen/webkit-extensions")
		.expect("create gen/webkit-extensions");
	let status = cc::Build::new()
		.debug(false)
		.get_compiler()
		.to_command()
		.args([
			"-shared",
			"-fPIC",
			"-O2",
			"-Wall",
			"-o",
			EXTENSION_OUTPUT,
			EXTENSION_SOURCE,
		])
		.args(String::from_utf8_lossy(&flags.stdout).split_whitespace())
		.status()
		.expect("run the C compiler");
	assert!(status.success(), "compiling {EXTENSION_SOURCE} failed");
}
