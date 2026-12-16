<!-- Nightgilt change record. Every section is required; write "none" rather than deleting one. -->

## Register items

<!-- The REGISTER.md sections and lines this change addresses, e.g. "§19 Implement reliable focus restoration". -->

## Root cause

<!-- What in the code caused the defect, with file:line. A change that only hides a symptom says so here. -->

## Evidence

<!-- Tests added or run (file names and pass counts), screenshots, device runs. Say plainly what was NOT verified
     (no physical iPhone, no Xcode build, no TestFlight install). Compiling, packaging or uploading is not evidence that a
     defect is fixed. -->

## Test changes

<!-- Added tests need no justification. Any removed or rewritten assertion needs a `Test-change: <reason>` commit trailer;
     CI runs `bun scripts/check-test-justification.ts` and fails without one. Acceptance criteria must not be weakened to pass CI. -->

## Still outstanding

<!-- What this change does not fix, and any register item that remains open. No silent scope reductions or feature removals. -->

## Release impact

- [ ] This change has a product-level purpose (not only a build-number or test bump).
- [ ] No feature, safeguard or license attribution was removed.
- [ ] No Grindr client identity, headers, device fingerprint or CAPTCHA handling was changed.
