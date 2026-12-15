#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp="$(mktemp -d "${TMPDIR:-/tmp}/nightgilt-notification-expiry.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
source_file=src-tauri/gen/apple/NotificationService/NotificationService.m
test_file=scripts/ios/notification-service-expiry-test.m

xcrun --sdk macosx clang -fobjc-arc -fblocks -Wall -Wextra -Werror \
  -framework Foundation -framework UserNotifications \
  "$source_file" "$test_file" -o "$tmp/notification-expiry-test"
"$tmp/notification-expiry-test"

for spec in 'iphoneos arm64-apple-ios16.4' 'iphonesimulator x86_64-apple-ios16.4-simulator'; do
  read -r sdk target <<< "$spec"
  xcrun --sdk "$sdk" clang -target "$target" \
    -isysroot "$(xcrun --sdk "$sdk" --show-sdk-path)" \
    -fapplication-extension -fobjc-arc -fblocks -Wall -Wextra -Werror \
    -fsyntax-only "$source_file"
  echo "PASS: notification extension compiles for $target"
done
