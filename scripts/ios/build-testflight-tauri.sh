#!/usr/bin/env bash
# Tauri 2.12.4 preserves the main executable's entitlements before Apple
# export, but not those of embedded extensions. Limit the fix to this build.
set -euo pipefail
version=2.12.4
sha=9966558da94fd1c9485d0d78f12233bea5fd4235826fb78e930fe7a26910b956
: "${RUNNER_TEMP:?GitHub runner temp directory is required}"
src="$(mktemp -d "$RUNNER_TEMP/testflight-tauri.XXXXXX")"
trap 'rm -rf "$src"' EXIT
curl -fsSL --retry 3 "https://static.crates.io/crates/tauri-cli/tauri-cli-${version}.crate" -o "$src/source.crate"
printf '%s  %s\n' "$sha" "$src/source.crate" | shasum -a 256 -c -
tar -xzf "$src/source.crate" -C "$src"
cd "$src/tauri-cli-$version"
python3 - <<'PY'
from pathlib import Path
p = Path("src/mobile/ios/build.rs")
original = p.read_text()
anchor = """          self_signed_cert_keychain
            .sign(
              &app_dir.join(config.app().stylized_name()),"""
assert original.count(anchor) == 1, "Pinned Tauri signing block not found"
extension = """          // Reattach the NotificationService's entitlements on the archive
          // before Xcode performs the real Apple Distribution signing.
          let extension = app_dir.join("PlugIns/NotificationService.appex");
          let entitlements = config
            .project_dir()
            .join("NotificationService/NotificationService.entitlements");
          self_signed_cert_keychain
            .sign(&extension, Some(&entitlements), false)
            .map_err(Box::new)?;

"""
p.write_text(original.replace(anchor, extension + anchor))
PY
CARGO_PROFILE_RELEASE_OPT_LEVEL=1 CARGO_PROFILE_RELEASE_LTO=false \
  cargo install --locked --path . --root "$RUNNER_TEMP/testflight-tauri-cli"
"$RUNNER_TEMP/testflight-tauri-cli/bin/cargo-tauri" --version
