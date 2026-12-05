"""Prepare only the ephemeral Xcode Cloud checkout for a native iOS archive."""
import json
import plistlib
import re
import sys
from pathlib import Path

apple, cli = map(Path, sys.argv[1:3])
toolchain = sys.argv[3]
assert re.fullmatch(r"\d+\.\d+\.\d+", toolchain)

script = cli / "src/mobile/ios/xcode_script.rs"
source = script.read_text()
anchor = "let cli_options = read_options(MobileTarget::Ios, dirs.tauri)?;"
assert source.count(anchor) == 1
replacement = """let cli_options = if std::env::var("OPEN_GRIND_XCODE_CLOUD_ARCHIVE").as_deref() == Ok("1") {
    crate::mobile::CliOptions {
      dev: false,
      features: vec!["tauri/custom-protocol".into()],
      args: vec!["--lib".into(), "--locked".into()],
      ..Default::default()
    }
  } else {
    read_options(MobileTarget::Ios, dirs.tauri)?
  };"""

pbx = apple / "open-grind.xcodeproj/project.pbxproj"
project = pbx.read_text()
assert project.count("bun tauri ios xcode-script ") == 1
assert project.count('shellScript = "bun \\"') == 1
path = '/opt/homebrew/opt/rustup/bin:/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$HOME/.cargo/bin:$PATH'
env = f"export PATH={path} RUSTUP_TOOLCHAIN={toolchain} CMAKE_GENERATOR=Ninja"
quoted = chr(92) + chr(34)
cmd = f'{quoted}$SRCROOT/.xcode-cloud-tools/bin/cargo-tauri{quoted} ios xcode-script '
project = project.replace(
    "bun tauri ios xcode-script ",
    f'{env}; OPEN_GRIND_XCODE_CLOUD_ARCHIVE=1 {cmd}',
).replace('shellScript = "bun \\"', f'shellScript = "{env}; bun \\"')

build = json.loads((apple.parent.parent / "tauri.ios.conf.json").read_text())["bundle"]["iOS"]["bundleVersion"]
assert re.fullmatch(r"\d+", build)
plists = []
for rel in ("open-grind_iOS/Info.plist", "NotificationService/Info.plist"):
    path = apple / rel
    metadata = plistlib.loads(path.read_bytes())
    metadata["CFBundleVersion"] = build
    plists.append((path, plistlib.dumps(metadata, sort_keys=False)))

script.write_text(source.replace(anchor, replacement))
pbx.write_text(project)
for path, raw in plists:
    path.write_bytes(raw)
print(f"Prepared app and extension metadata for source build {build}")
