# Audit: inherited in-app updater (open-grind-update)

Status: **mitigated** — app self-updates from upstream are off by default for Nightgilt.

## Finding
- `src-tauri/src/api/update/mod.rs:71` registers the Tauri plugin `open-grind-update`; `src-tauri/src/lib.rs:272-273` loads it on Android and desktop (not iOS).
- `src-tauri/src/api/update/client.rs:8` hard-codes `RELEASE_ORIGIN = https://git.opengrind.org/`.
- `src-tauri/src/api/update/component.rs:42-49` (`APP`) fetches `open-grind/open-grind` releases with asset stem `open-grind`.
- `src-tauri/src/api/update/verify.rs:11` pins the upstream Open Grind release key.
- Consequence: on Android/desktop the "update" offered to a Nightgilt build is upstream Open Grind, signed by upstream, and installing it replaces Nightgilt.

## Fix (this pass)
- Rust: `src-tauri/src/api/update/install/mod.rs:138` `capability_for` now returns
  `Unsupported::ExternallyManaged { installer: "nightgilt" }` for the `app` component unless the
  crate is built with the new Cargo feature `upstream-updater` (`src-tauri/Cargo.toml`, off by default).
  `Session::open` (session.rs:27) routes check/download/install through it, so all three are refused.
  Unit tests: `fork_gate_tests` at the end of install/mod.rs.
- Frontend: `src/lib/updates/upstream-updater.ts` — `upstreamAppUpdaterEnabled()` reads
  `NIGHTGILT_UPSTREAM_UPDATER` (default unset → off). `src/lib/updates/index.ts` reports the same
  externally-managed capability without invoking the backend, returns "no update" from `checkForUpdate`
  for `app`, and throws from `startUpdateDownload`/`installUpdate` for `app`.
  Tests: `src/lib/updates/upstream-updater.test.ts` (9). Existing updater suites run with the flag on
  (`vite.config.mjs` `test.env`) so the inherited code stays covered.
- Nothing was deleted. To re-enable: `NIGHTGILT_UPSTREAM_UPDATER=1` at frontend build **and**
  `--features upstream-updater` for the Rust crate. Only do this after pointing `client.rs` and
  `verify.rs` at Nightgilt-owned releases and keys.

## Not changed (deliberately)
- Add-on components (`google-oauth`, `recaptcha`, `fcm`; component.rs:51-77) are separate Android
  packages tied to sign-in and push. They are left on their existing path: changing them touches
  Grindr login plumbing, which is out of bounds.
- Manual "download" links (`src/lib/updates/app-update.ts:6-10`) still point at opengrind.org /
  Play / F-Droid listings. With self-updates off, Android and desktop "Update app" now opens those
  pages. Follow-up: point them at a Nightgilt release page once one exists (owner decision).
- iOS is unaffected: the plugin is not compiled for iOS and `updatesAvailableHere()` is false there.

## Risk
- Rust was not compiled in this environment (no cargo). The change is small and mirrors existing
  types, but CI must build it (`cargo test --lib` on Linux runs `fork_gate_tests`).
