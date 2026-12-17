# Audit: business logic inside presentation components (register §21)

Measure: non-blank lines inside `<script>` blocks of each `.svelte` file. A long script means state machines,
API calls and data shaping live in the component rather than in a tested `.ts` module beside it.
Enforced by `scripts/lib/script-size.test.ts` (rules in `scripts/lib/script-size.ts:5`): new or existing files may
not pass 250 script lines; the five files already over it may not pass 300 and should only shrink.

## Largest scripts (pass 3 snapshot)
| Script lines | File | What should move out |
| ---: | --- | --- |
| 265 | `src/lib/components/feedback/DataRefreshControl.svelte:1` | refresh scheduling/backoff → `src/lib/app-data` |
| 258 | `src/routes/(protected)/chat/[conversationId]/messages/ConversationMessages.svelte:1` | paging + read-receipt bookkeeping → a `.svelte.ts` store |
| 256 | `src/routes/(protected)/chat/ConversationsList.svelte:1` | filtering/search/sort → `src/lib/chat` |
| 255 | `src/lib/components/feedback/AccountStatusAlert.svelte:1` | event wiring + status mapping → `src/lib/api` (also a boundary item, see `frontend-boundaries.md`) |
| 254 | `src/routes/(protected)/chat/[conversationId]/messages/message/Message.svelte:1` | per-type rendering decisions → pure helpers |
| 250 | `src/routes/auth/sign-in/SignInForm.svelte:1` | left alone: sign-in is out of scope for Nightgilt changes |
| 240 | `src/routes/(protected)/chat/[conversationId]/messages/message/voice-message/VoiceMessage.svelte:1` | playback state → `src/lib/platform/voice-audio.ts` |
| 225 | `src/routes/(protected)/(navbar)/settings/(subpage)/profile/ProfileForm.svelte:1` | save baseline/diff → `.ts` |
| 220 | `src/routes/(protected)/chat/[conversationId]/message-composer/voice-message/ComposerVoiceMessage.svelte:1` | recorder state → `src/lib/platform/voice-recorder.ts` |
| 217 | `src/lib/components/location-chooser/GeoMap.svelte:1` | map gesture maths → `.ts` |
| 215 | `src/lib/components/shared/MediaImage.svelte:1` | retry/backoff → `.ts` |

Totals: 11 files over 200 script lines, 25 over 150, of 575 `.svelte` files.

## Why no extraction in this row
Every file above is under active edit by sibling worktrees in this pass (chat, location, media). Moving logic out of
them now would conflict on merge; the cap stops them growing in the meantime. Do the extractions one file per commit
after the pass merges, each with a unit test for the moved module.
