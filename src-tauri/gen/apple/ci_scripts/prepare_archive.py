"""Prepare only the ephemeral Xcode Cloud checkout for a native iOS archive."""
import json
import os
import plistlib
import re
import sys
import urllib.parse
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
# Build variables contain only a URL and public P-256 verification keys.
# Never propagate APNs private signing material to the app archive.
relay_names = ("NIGHTGILT_PUSH_URL", "NIGHTGILT_PUSH_RELAY_KEY", "NIGHTGILT_PUSH_VAPID_KEY")
relay = {name: os.environ.get(name, "") for name in relay_names}
if any(relay.values()):
    if not all(relay.values()):
        raise SystemExit("Incomplete Nightgilt public relay configuration")
    url = urllib.parse.urlsplit(relay["NIGHTGILT_PUSH_URL"])
    if (not re.fullmatch(r"https://[A-Za-z0-9.-]+(?::443)?/?", relay["NIGHTGILT_PUSH_URL"])
            or not url.hostname or url.hostname.lower().rstrip(".") == "push.opengrind.org"
            or not re.fullmatch(r"04[0-9a-fA-F]{128}", relay["NIGHTGILT_PUSH_RELAY_KEY"])
            or not re.fullmatch(r"[A-Za-z0-9_-]{87}", relay["NIGHTGILT_PUSH_VAPID_KEY"])):
        raise SystemExit("Invalid Nightgilt public relay configuration")
    env += " " + " ".join(f"{name}={relay[name]}" for name in relay_names)

if (
    os.environ.get("CI_XCODE_CLOUD", "").upper() == "TRUE"
    and os.environ.get("CI_BRANCH") == "fix/nightgilt-regression-20261215"
):
    env += " NIGHTGILT_PRIVATE_PUSH_TEST=1"
quoted = chr(92) + chr(34)
cmd = f'{quoted}$SRCROOT/.xcode-cloud-tools/bin/cargo-tauri{quoted} ios xcode-script '
project = project.replace(
    "bun tauri ios xcode-script ",
    f'{env}; OPEN_GRIND_XCODE_CLOUD_ARCHIVE=1 {cmd}',
).replace('shellScript = "bun \\"', f'shellScript = "{env}; bun \\"')

if os.environ.get("CI_XCODE_CLOUD", "").upper() == "TRUE":
    build = os.environ.get("CI_BUILD_NUMBER", "")
    if not re.fullmatch(r"[1-9][0-9]*", build):
        raise SystemExit("Xcode Cloud did not provide a valid CI_BUILD_NUMBER")
else:
    config = json.loads((apple.parent.parent / "tauri.ios.conf.json").read_text())
    build = config["bundle"]["iOS"]["bundleVersion"]
    if not re.fullmatch(r"[1-9][0-9]*", build):
        raise SystemExit("The source iOS build number is invalid")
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
print(f"Prepared app and extension metadata for build {build}")
