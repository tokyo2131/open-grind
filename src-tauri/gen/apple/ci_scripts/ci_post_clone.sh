#!/bin/bash
# Xcode Cloud bootstraps the native archive, not Tauri's interactive build command.
# Distribution remains disabled while validating the native archive.
set -euo pipefail
apple="$(cd "$(dirname "$0")/.." && pwd)"
root="$(cd "$apple/../../.." && pwd)"
toolchain="$(sed -n 's/^channel = "\([^"]*\)"/\1/p' "$root/rust-toolchain.toml")"
test -n "$toolchain"
[[ "$(uname -m)" == arm64 ]]
xcodebuild -version | grep -Fi 'Build version 27A266a'
[[ "$(xcrun --sdk iphoneos --show-sdk-build-version)" == 24A430 ]]
bash "$root/scripts/ios/verify-notification-service-expiry.sh"
python3 "$apple/ci_scripts/test_prepare_archive.py"

# Establish the tools before entering the checkout so rustup does not install
# the unrelated desktop/Android targets specified in rust-toolchain.toml.
cd "$HOME"
export HOMEBREW_NO_AUTO_UPDATE=1
brew install bun node@24 rustup cmake ninja go pkg-config
rust_bin="$(brew --prefix rustup)/bin"
node_bin="$(brew --prefix node@24)/bin"
brew_bin="$(brew --prefix)/bin"
export PATH="$rust_bin:$node_bin:$brew_bin:$HOME/.cargo/bin:$PATH"
# swift-rs uses llvm-objcopy to restore Swift C exports under Xcode 27.
rustup toolchain install "$toolchain" --profile minimal --target aarch64-apple-ios --component llvm-tools
export RUSTUP_TOOLCHAIN="$toolchain"
sysroot="$(rustc --print sysroot)"
host="$(rustc -vV | sed -n 's/^host: //p')"
test -x "$sysroot/lib/rustlib/$host/bin/llvm-objcopy"
export CMAKE_GENERATOR=Ninja
cd "$root"
bun install --frozen-lockfile
bun run build
mkdir -p "$apple/assets"
cp LICENSE "$apple/assets/Open-Grind-LICENSE.txt"

# Standalone Xcode archive has no parent Tauri process to supply CLI options.
# Keep Tauri's existing iOS SDK setup, Swift flags and archive validation.
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
version=2.12.4
url="https://static.crates.io/crates/tauri-cli/tauri-cli-$version.crate"
curl -fsSL --retry 3 "$url" -o "$work/source.crate"
printf '%s  %s\n' 9966558da94fd1c9485d0d78f12233bea5fd4235826fb78e930fe7a26910b956 "$work/source.crate" | shasum -a 256 -c -
tar -xzf "$work/source.crate" -C "$work"
python3 "$apple/ci_scripts/prepare_archive.py" "$apple" "$work/tauri-cli-$version" "$toolchain"

CARGO_PROFILE_RELEASE_OPT_LEVEL=1 CARGO_PROFILE_RELEASE_LTO=false \
  cargo install --locked --path "$work/tauri-cli-$version" --root "$apple/.xcode-cloud-tools"
