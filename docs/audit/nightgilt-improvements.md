# Audit: genuine functional improvements over inherited Open Grind (register §21)

Every change Nightgilt has made since the 12024 snapshot (`745d5e7`), grouped, with the test that proves it.
Test paths are cited as `file:1` so `scripts/lib/audit-refs.test.ts` fails if a cited test disappears.
Formatting-only commits are left out. Changes made before the snapshot are squashed into it and cannot be
separated here.

## iOS look and navigation (6)

| Commit | Change | Evidence |
| --- | --- | --- |
| 965df29 | fix(ios dock): keep Browse scroll-to-top clear of the dock; clip dock glass to its capsule | no unit test (visual/CSS; check on device) |
| 7c25d37 | fix(native dock): hand the glass paint across NavBar remounts instead of flashing | `src/lib/platform/native-glass-dock.test.ts:1` |
| cfbea40 | fix(dock): one icon set, filled active glyph, one badge placement on every dock | `src/lib/components/shared/NavBar.svelte.test.ts:1` |
| 5ff9ab7 | fix(ios nav): fade every tab switch, not only switches between tab roots | `src/lib/components/navigation/stack/ScreenStack.svelte.test.ts:1`, `src/lib/components/shared/dock-section.test.ts:1` |
| a5202b6 | test(platform): keep platform detection on src/lib/platform; audit native presentation | `scripts/lib/platform-detection.test.ts:1` |
| 95547dd | fix(branding): name Nightgilt in two iOS-visible messages; cap and sort remaining Open Grind strings | `e2e/voice-message.spec.ts:1`, `scripts/lib/upstream-branding.test.ts:1` |

## Accessibility (5)

| Commit | Change | Evidence |
| --- | --- | --- |
| a3cb448 | fix(a11y): return focus to the profile menu button when the report sheet closes | `src/routes/(protected)/(navbar)/profile/[profileId]/top-nav/ProfileActionsMenu.svelte.test.ts:1` |
| ef7790b | fix(a11y): announce how many PIN digits are entered; test every app-lock path | `src/lib/components/app-lock/AppLock.svelte.test.ts:1` |
| fa37cc2 | fix(a11y): grow small touch targets to 44pt without changing their look | no unit test (visual/CSS; check on device) |
| 26a2ed6 | test(a11y): cover iOS Dynamic Type scaling in system-text-size | `src/lib/platform/system-text-size.test.ts:1` |
| 832a5ce | fix(a11y): announce PIN setup steps and accept hardware-keyboard digits | `src/routes/(protected)/(navbar)/settings/(subpage)/app/pin/pin-page.svelte.test.ts:1` |

## Chat, Inbox and Browse behaviour (11)

| Commit | Change | Evidence |
| --- | --- | --- |
| 4edc4f6 | fix(dock): always select exactly one tab, incl. nested settings and profiles | `src/lib/components/shared/NavBar.svelte.test.ts:1`, `src/lib/components/shared/dock-section.test.ts:1` |
| d7146ed | fix(chat): set message text at the iOS body size, enlarge emoji-only messages, cap bubble width at 80% of the row | `src/routes/(protected)/chat/[conversationId]/messages/message/Message.svelte.test.ts:1`, `src/routes/(protected)/chat/[conversationId]/messages/message/message-typography.test.ts:1` |
| 7cf7126 | fix(profiles): show readable tag labels instead of raw tag keys | `src/lib/model/users/tags.test.ts:1`, `src/routes/(protected)/(navbar)/profile/[profileId]/ProfileTags.svelte.test.ts:1` |
| d35a7ff | fix(browse ios): stop the collapsing header from re-triggering itself | `src/routes/(protected)/(navbar)/(root)/header-direction.test.ts:1` |
| f6880b0 | fix(activity): anchor the selected-tab highlight to the tab row | `src/routes/(protected)/(navbar)/interest/interest-layout.svelte.test.ts:1` |
| 671d83c | fix(inbox ios): keep the inbox scroll-to-top clear of the dock | `src/routes/(protected)/chat/ConversationsList.svelte.test.ts:1` |
| a53f137 | fix(location): time out a GPS fix that never arrives so Locate Me never sticks | `src/lib/location/location-request.svelte.test.ts:1` |
| f903c98 | fix(chat): keep a reader's place when the composer grows or shrinks | `src/routes/(protected)/chat/[conversationId]/messages/ConversationMessages.svelte.test.ts:1` |
| 8aef685 | fix(inbox): make conversation search ignore accents and repeated spaces; cover it with tests | `src/lib/chat/conversation-search.test.ts:1` |
| aed9999 | fix(inbox): give the filter toggles the same idle fill and transition as the drawer chips | no unit test (visual/CSS; check on device) |
| 66c0488 | fix(profiles): keep the save baseline honest when only half a profile save succeeds | `src/routes/(protected)/(navbar)/settings/(subpage)/profile/profile-photo-order.test.ts:1` |

## Settings and notifications (8)

| Commit | Change | Evidence |
| --- | --- | --- |
| 18b0585 | fix(settings): always show the Notifications row on iOS | `src/routes/(protected)/(navbar)/settings/(subpage)/app/app-settings-page.svelte.test.ts:1` |
| 43d421a | fix(branding): name Nightgilt in iOS settings and permission prompts | `src/lib/i18n/nightgilt-branding.test.ts:1` |
| 41aaed4 | fix(settings): share the iOS grouped list across Account and Security | `src/routes/(protected)/(navbar)/settings/(subpage)/account/account-page.svelte.test.ts:1`, `src/routes/(protected)/(navbar)/settings/(subpage)/app/security/security-page.svelte.test.ts:1` |
| 3ac7992 | fix(settings): don't let the grouped-list hint throw when the platform is unknown | no unit test (visual/CSS; check on device) |
| 107b897 | fix(settings): give Security rows the same leading glyph as other settings | `src/routes/(protected)/(navbar)/settings/(subpage)/settings-grouped-list.svelte.test.ts:1` |
| 944e988 | fix(notifications): say why reconnecting the private relay failed | `src/lib/push/relay-reconnect.test.ts:1`, `src/routes/(protected)/(navbar)/settings/(subpage)/app/notifications/NotificationModeSetting.svelte.test.ts:1` |
| 40c39ca | feat(notifications): show the private relay's enrolment status on iOS | `src/lib/push/relay-reconnect.test.ts:1`, `src/routes/(protected)/(navbar)/settings/(subpage)/app/notifications/NotificationModeSetting.svelte.test.ts:1` |
| fe4d168 | fix(settings): join switch rows and every subpage's rows to the iOS grouped list | `src/routes/(protected)/(navbar)/settings/(subpage)/settings-subpage-layout.svelte.test.ts:1` |

## Safety and release engineering (12)

| Commit | Change | Evidence |
| --- | --- | --- |
| 6116208 | ci: require a reason for removed or rewritten tests; run UI validation on PRs | `scripts/lib/test-change-justification.test.ts:1` |
| e040824 | fix(updater): disable upstream Open Grind app self-updates for Nightgilt by default | `src/lib/updates/upstream-updater.test.ts:1` |
| 92c3b84 | test(google-oauth): skip vendored-script cases when the submodule is not checked out | `src/routes/auth/sign-in/google/oauth-init-shape.test.ts:1` |
| f195c29 | chore(ios): check CFBundleVersion matches tauri.ios.conf.json and align it to 12024 | `scripts/lib/ios-build-number.test.ts:1` |
| 7613be0 | ci(nightgilt-ui): separate lint and svelte-check steps, check iOS build numbers, pin Node via .nvmrc | `scripts/lib/ios-build-number.test.ts:1` |
| e981917 | docs(audit): inventory inherited frontend components; test that audit file:line citations stay valid | `scripts/lib/audit-refs.test.ts:1`, `scripts/lib/component-inventory.test.ts:1` |
| 123806c | chore(shared): drop unimported ReferenceHeading; audit redundant inherited components and guard against unused shared ones | `scripts/lib/unused-shared-components.test.ts:1` |
| 5d2d0fd | refactor(boundary): route clipboard writes through #lib/platform/clipboard; freeze direct Tauri imports in presentation code | `scripts/lib/frontend-boundaries.test.ts:1`, `src/lib/platform/clipboard.test.ts:1` |
| 410120f | test(boundary): give the source-tree scan room on a loaded machine | `scripts/lib/frontend-boundaries.test.ts:1` |
| e026b19 | test(architecture): cap logic in .svelte scripts; audit the heaviest components | `scripts/lib/script-size.test.ts:1` |
| bfaf00f | test(design-system): keep chromatic colour literals out of components; audit the token layers | `scripts/lib/colour-literals.test.ts:1` |
| 1cd5a72 | test(architecture): lock component layering (lib never imports routes, no cross-area route imports); audit shared components | `scripts/lib/component-layering.test.ts:1` |

Totals: 42 changes, 38 with a unit test, 4 visual-only (verify on iPhone).

What counts as an improvement and what does not: behaviour fixes, accessibility, iOS-native presentation and
fork safety are counted. Grindr client identity, paid features and location are never touched, so nothing here
adds capability on the Grindr side.

## Browse location evidence (register §4)

- The existing automatic-move path preserves the mounted grid and replays fresh pages before replacing it. It retains coarse-cell privacy and never combines profiles from old and new locations. See `src/lib/grid/grid-state-live-location.svelte.test.ts:1`.
- Browser regression: GPS tracking enabled, iOS presentation, 222 m simulated move across cells after paging. The test waits for both the persisted new cell and refresh completion, then requires the actual scroller to remain within 12 pixels of its prior offset. See `e2e/gps-auto-tracking.spec.ts:208`.
- This evidence covers the normal two-page path in Chromium with the app's iOS platform shim. An iPhone/WKWebView run, slow or sparse replacement grids, and scrolling beyond the four-page replay budget are not verified by it.
