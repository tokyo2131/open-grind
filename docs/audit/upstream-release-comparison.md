# Audit: Nightgilt against Viktor's Open Grind releases (register §21)

Source: the public upstream release notes at
https://git.opengrind.org/api/v1/repos/open-grind/open-grind/releases (read 2026-12-17; latest upstream tag
`v0.1.0-rc.2`, published 2026-12-15). Nightgilt's `package.json` version is `0.1.0-rc.2-dev`, so it forked from
the rc.2 development line. Each upstream feature was looked for in this tree; the citation is where it lives.

## Present in Nightgilt (user-facing, iOS-relevant)
| Upstream feature (release) | Where in Nightgilt |
| --- | --- |
| Right Now (rc.2) | `src/routes/(protected)/(navbar)/right-now/RightNowFeedScreen.svelte:1` |
| Voice messages (rc.2) | `src/routes/(protected)/chat/[conversationId]/messages/message/voice-message/VoiceMessage.svelte:1` |
| Discreet app icons (rc.2) | `src/lib/platform/disguise.svelte.ts:7` |
| Discard-changes confirmation (rc.2) | `src/lib/components/shared/DiscardChangesDialog.svelte:1` |
| Copy profile ID (rc.2) | `src/routes/(protected)/(navbar)/profile/[profileId]/top-nav/ProfileMenu.svelte:19` |
| Location messages (rc.1) | `src/routes/(protected)/chat/[conversationId]/messages/message/LocationMessage.svelte:1` |
| GIF and Gaymoji messages (rc.1) | `src/routes/(protected)/chat/[conversationId]/message-composer/stickers/ComposerStickersMenu.svelte:19` |
| Paste / drag-and-drop media (rc.1) | `src/routes/(protected)/+layout.svelte:8` |
| "Tribes They're Into" filter (rc.1) | `src/lib/i18n/locales/en/common.json:105` |
| Conversation filters (beta.5) | `src/routes/(protected)/chat/ConversationsList.svelte:34` |
| Albums, profile photo upload, reports, scroll-to-top, swipeable profiles (beta.5) | see `inherited-components.md` (`album`, `report`, `profile` areas) |
| 28 UI languages incl. French and Russian (rc.2) | `src/lib/i18n/locales/` |

## Missing or not carried over
1. **Re-send a failed message** (rc.2 "failed messages can now be re-sent"). Nightgilt marks the bubble "Not sent"
   (`src/routes/(protected)/chat/[conversationId]/messages/message/Message.svelte:496`) but offers no way to retry it.
   No resend action exists in `src/lib/chat` or `src/lib/api/messaging`. **Gap to build next** (chat-owned; not
   attempted here because the chat files are being edited in a sibling worktree).
2. Upstream-only platform items that do not apply to an iOS-first fork: Android UnifiedPush/FCM add-ons, desktop
   notifications, Linux AppImage, Windows runtime fixes, the Android reCAPTCHA helper flow.
3. Upstream's iOS push through its own relay (rc.2) depends on upstream infrastructure; Nightgilt's relay status work
   is in `nightgilt-improvements.md`.

## Deliberately not compared
Upstream entries about the Grindr API client version/user agent, captcha, sign-in and the location-based
entitlement bypass are outside what Nightgilt changes, so they are neither copied nor tracked here.

## Caveat
Presence was checked by finding the feature's code and strings, not by running each flow. Behaviour parity on
iPhone needs a device pass.
