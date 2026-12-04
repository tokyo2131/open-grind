# Successful TestFlight IPA source provenance

Date: 2026-12-04
Repository: `tokyo2131/open-grind`
Successful workflow run: https://github.com/tokyo2131/open-grind/actions/runs/47236051394
Job: `ios` (ID `144715384215`)

## Exact source revision

The successful TestFlight IPA was built from:

`c7fcbf2325453abb027bbe3f7d9339b7ea70cce6`

The job log records the checkout fetch of that exact SHA and then runs:

```text
git log -1 --format=%H
c7fcbf2325453abb027bbe3f7d9339b7ea70cce6
```

This is the exact source revision for the successful IPA, not an inference from a later artifact branch.

## Build evidence

The same job records:

- Job conclusion: success.
- Xcode 27 toolchain verification.
- Download and compile of `grindr v0.36.0+26.26.0.198829`.
- `** BUILD SUCCEEDED **`.
- Output: `Open Grind.ipa` under `src-tauri/gen/apple/build/arm64/`.
- Bundle version: `12000`.
- Distribution signatures and App Group check: PASS for the main app and NotificationService.
- App Store Connect archive validation: PASS.
- App Store Connect upload: PASS.

The workflow's own final message says upload succeeded and Apple processing is separate. This establishes a successful signed IPA build and upload, not a completed Apple processing or live authentication result.

## Isolated branch comparison

The existing `audit/ios-recaptcha-arm64` branch is already based directly on the exact successful source revision above.

Comparison:
- Base: `c7fcbf2325453abb027bbe3f7d9339b7ea70cce6`
- Isolated branch tip: `6578e37a8223829a0fb958329f720438a9cda68e`
- Branch ancestry: five commits ahead, zero behind.
- Changed paths relative to the successful source: only `.github/workflows/open-grind-ios-validation.yml` and `AUDIT/IOS-RECAPTCHA-ARM64-AUDIT-2026-12-04.md`.
- No application source files changed on the isolated branch.

The following build-defining files were compared byte-for-byte between the successful source revision and the isolated branch and are identical:
- `.github/workflows/open-grind-testflight.yml`
- `src-tauri/tauri.ios.conf.json`
- `src-tauri/Cargo.toml`
- `src-tauri/Cargo.lock`

The dependency is already `grindr = "0.36"`, locked to `0.36.0+26.26.0.198829`, on both revisions.

## Disposition

There are no missing successful-build application changes to cherry-pick into `audit/ios-recaptcha-arm64`. The branch already inherits the exact source and build configuration that produced IPA build 12000. The legitimate reproduction is therefore the verified ancestry and byte-identical build configuration, not an additional API patch.

Do not cherry-pick the later `artifact/ios-054-12000` changes as if they produced build 12000. That branch was updated after the successful run and changes the bundle version to `12001`, plus changes the workflow to build without a second upload and save a downloadable artifact.

## Scope boundary

This provenance check does not establish:
- that the iOS reCAPTCHA plugin is accepted by Grindr's backend;
- that the Google assessment token is accepted by Grindr;
- that the IPA successfully authenticates a live Grindr account;
- that the current isolated branch has passed a fresh native Xcode 27 build.

The separate companion-native archive is a different source snapshot. Its Cargo dependency version must not be used as evidence that the successful Open Grind IPA needs a new API upgrade.
