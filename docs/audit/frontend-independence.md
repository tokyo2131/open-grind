# Nightgilt frontend independence: charter (register §21)

Nightgilt is its own app built on Open Grind's engine, not a stack of interface patches over Open Grind. From this
pass on, a frontend change is judged against the rules below, and the rules that can be checked by code are checked
in CI (`bun run test:unit` runs every `scripts/lib/**/*.test.ts`).

| Rule | Enforced by | Audit |
| --- | --- | --- |
| Presentation reaches native code only through `src/lib` | `scripts/lib/frontend-boundaries.test.ts` | `frontend-boundaries.md` |
| Components stay thin; logic lives in tested `.ts` modules | `scripts/lib/script-size.test.ts` | `logic-in-presentation.md` |
| Colour comes from theme tokens | `scripts/lib/colour-literals.test.ts` | `design-system.md` |
| Shared components live in `src/lib/components`; no cross-area route imports | `scripts/lib/component-layering.test.ts` | `shared-components.md` |
| No dead shared components | `scripts/lib/unused-shared-components.test.ts` | `redundant-components.md` |
| Platform choices go through `src/lib/platform/os.ts` | `scripts/lib/platform-detection.test.ts` | `native-presentation.md` |
| "Open Grind" in English UI text only falls | `scripts/lib/upstream-branding.test.ts` | `upstream-presentation.md` |
| Audit citations stay true | `scripts/lib/audit-refs.test.ts` | this folder |
| iOS build numbers agree | `scripts/check-ios-build-number.ts` (CI step) | — |

Every baseline in those tests may only shrink. Raising one needs a written reason in the commit, the same way
`scripts/check-test-justification.ts` already requires one for rewritten tests.

What stays inherited on purpose: the Grindr API client, sign-in, captcha and client identity (Nightgilt does not
change them), and the Android/desktop add-on apps.
