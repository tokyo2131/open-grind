# Audit: upstream presentation dependencies (register §21)

## npm dependencies
Every runtime dependency in `package.json` is imported somewhere in `src/`, `scripts/` or the build config,
except `brace-expansion` (`package.json:64`, `package.json:86`), which is a security override for a transitive
dependency, not a presentation dependency. The presentation stack inherited from Open Grind (bits-ui, shadcn-svelte
primitives, phosphor-svelte icons, svelte-sonner toasts, Tailwind) is all in active use. Replacing any of it is a
redesign, tracked in `design-system.md` and `inherited-components.md`, not a dead-dependency cleanup.

## "Open Grind" in user-facing English text (183 → cap enforced)
`scripts/lib/upstream-branding.test.ts` caps mentions across `src/lib/i18n/locales/en/*.json` at 183; lower the cap as
strings move to Nightgilt. Breakdown (en):

| Group | Where | Verdict |
| --- | --- | --- |
| Separately installed upstream add-ons (Google OAuth app, reCAPTCHA helper, FCM / Notifications app) — most of `updates.json` (128) | `src/lib/i18n/locales/en/updates.json:4`, `src/lib/i18n/locales/en/settings.json:349` | **Accurate**: those apps really are Open Grind's. Keep. Android-only. |
| Sign-in and captcha text (19 in `auth.json`) | `src/lib/i18n/locales/en/auth.json:5` | **Out of scope**: sign-in is client-identity territory Nightgilt does not edit. |
| Client version / location-bypass text | `src/lib/i18n/locales/en/feedback.json:146`, `src/lib/i18n/locales/en/feedback.json:163` | **Out of scope** (client version, location). |
| Upstream project links (website, source, announcements, discussion, translate) | `src/lib/i18n/locales/en/settings.json:44` | Keep until Nightgilt has its own; credits upstream (MIT). |
| Upstream push relay server ("Open Grind's server…") | `src/lib/i18n/locales/en/settings.json:336` | Accurate while Nightgilt uses that relay. |
| Desktop/Android app self-references (window menu, apps menu, document title, WebView warnings) | `src/lib/i18n/locales/en/shell.json:2`, `src/lib/i18n/locales/en/shell.json:116`, `src/lib/i18n/locales/en/common.json:55` | Should say Nightgilt; not shown on iPhone. Next pass. |

## Fixed this pass (iOS-visible self-references)
- `src/lib/i18n/locales/en/chat.json:370`: "Recording stopped because Nightgilt left the screen" (e2e label in
  `e2e/voice-message.spec.ts:563` updated to match).
- `src/lib/i18n/locales/en/feedback.json:64`: "Nightgilt couldn’t connect to Grindr to refresh your session…".

Other locales still carry their translated "Open Grind" wording for these two strings until retranslated; the
generator reports 0 translated messages for most locales, so English is what most users see.
