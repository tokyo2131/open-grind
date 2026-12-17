# Audit: platform-specific native presentation (register §21)

## How platform presentation works today
- One switch point: `src/lib/platform/os.ts:18` (`currentPlatform`) and `src/lib/platform/os.ts:41`
  (`looksLikeIos`, never throws). About 30 `.svelte` files branch on these.
- Pre-hydration hint: `src/app.html:65` shows per-platform content via `.plat-ios` etc. before the app boots.
- Native iOS chrome (Nightgilt's own): `src-tauri/native/glass_dock.m` (UIKit glass dock) and
  `src-tauri/native/relay_access.m`, compiled only for iOS (`src-tauri/build.rs:34`, `src-tauri/build.rs:62`),
  driven from `src/lib/platform/native-glass-dock.ts`. Grouped settings lists, iOS system back
  (`src/lib/platform/ios-system-back.ts`) and Dynamic Type (`src/lib/platform/system-text-size.ts`) follow the same
  pattern.

## Enforced this pass
`scripts/lib/platform-detection.test.ts`: nothing outside `src/lib/platform/` may sniff `navigator.userAgent`,
`navigator.platform` or `navigator.userAgentData` (0 today). Keeps platform choices on the one switch.

## Gaps (not addressed in this row)
1. Native presentation stops at the dock. Sheets, menus and alerts are web-drawn (bits-ui) on every platform; the
   next native candidates are action sheets (`UIAlertController`) and the context menu (`UIContextMenuInteraction`).
2. `os.ts` still says "Open Grind does not support …" in its error (`src/lib/platform/os.ts:32`); developer-facing only.
3. Visual parity with iOS can only be judged on a device: Ben to compare against `docs/design/nightgilt-iphone-reference.md`.
