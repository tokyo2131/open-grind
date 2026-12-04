# Companion-native API 26.26 port

## Provenance of the working TestFlight build

The working iPhone installation is Open Grind 0.5.4 (build 12000). GitHub Actions run 47236051394, job 144715384215, checked out `main` at `c7fcbf2325453abb027bbe3f7d9339b7ea70cce6`. Its build log explicitly records downloading and compiling `grindr v0.36.0+26.26.0.198829`.

At that exact source commit:
- `src-tauri/Cargo.toml` declares `grindr = "0.36"`.
- `src-tauri/Cargo.lock` pins `0.36.0+26.26.0.198829`.
- Crates.io checksum: `051814a84cabf10a0cc65a5378aedca084f54b2a92b85faaf0ecc82f841e7ded`.

The reported local companion-native project resolved `grindr 0.34.0+26.24.0.195444`. The separate 0.5.9 IPA advertises API `26.25.0.197500`. The working TestFlight build therefore uses the next API generation, 26.26.

## Port

The patch reproduces the API/dependency update from upstream Open Grind commit `9d2c90c99273bea72a63c49a923afeddb90cee0b` in the archived companion-native source:
- Cargo requirement 0.34 → 0.36.
- Locked crate version/checksum 0.34 / old checksum → 0.36 / verified checksum.
- User-Agent example 26.24 → 26.26.
- Generated credits metadata 0.34 → 0.36.

The upstream `grindr.rs` 0.35 → 0.36 diff changes the crate/API version and header build number. The relevant `src/auth.rs` and `src/client.rs` implementations were identical between those revisions. This is an API-version alignment, not a CAPTCHA implementation change.

## Validation

Static validation passed on the ported snapshot:
- TOML and JSON parse.
- Cargo manifest and lockfile agree on 0.36 / API 26.26.
- Lock checksum matches the successful TestFlight source.
- Only the four intended files changed.
- `git diff --check` passed.

Not run: native Cargo compilation, Xcode/iOS build, or live login. The connected environment cannot run the user's Mac toolchain. The user's successful fresh email/password login is confirmed by their report, but an A/B test has not isolated the API bump as the sole cause.

The patch does not change auth code, CAPTCHA behaviour, session teardown, credentials, Keychain data, or the working TestFlight installation.