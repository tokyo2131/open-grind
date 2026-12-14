# Nightgilt iPhone reference

Reference: Ben’s three-panel image selected on 14 December at 03:00 UTC and confirmed at 05:47 UTC. The object of review is the running UI, not a standalone mock-up.

| Surface | Visual anchor | Preserve |
| --- | --- | --- |
| Navigation | Four equal-width tabs, near-black solid rail, yellow selected label and underline. Browse, Activity, Inbox, You. | Right Now, taps and views remain reachable under Activity. Unread indicators, keyboard focus and safe area remain functional. Native glass is an explicit appearance option, not the reference default. |
| Browse | Top action row, big Nearby heading with a small yellow double slash, three photo columns and name/distance in a shadow at the foot. | Existing grid data, paging, status, scroll position, location controls and complete filter sheet. Keep real square tiles as previously requested. |
| Profile | Large photo above a yellow divider, bold name and age and clear inline Message and Tap actions. | Existing photo gestures, tap behaviour, account state, accessibility and all profile sections. Never expose private album thumbnails without permission. |
| Inbox | Bold heading, restrained yellow detail, search above real conversation rows. | Existing conversations, unread counts, previews, inbox filters, pagination, selection and deletion confirmation. Search in this pass covers loaded conversations only. |
| Inbox Requests | The reference shows a general Requests tab. | The ordinary Inbox contract has no verified request state. Right Now has a separate, post-scoped request queue. See the API findings below. |

Default reference palette: background #0c0c0b, accent #ffda32, content colours from the existing contrast-aware theme. Saved custom palettes, platform fallbacks and PIN rules are unchanged. Never treat a browser rendering as evidence of UIKit rendering. Do not ship another build based on a screenshot alone.

The iPhone profile’s Private albums section loads the latest page only when expanded. It lists viewable, indefinite shares sent by that profile in the matching conversation, without thumbnail URLs. Opening an album requires a fresh permission response. Temporary and older shares remain in their existing chat.

## Inbox Requests: API findings

Nightgilt’s [Inbox API](../../src/lib/api/messaging/conversations.ts) calls `POST /v4/inbox`. The [published Open Grind reference](https://opengrind.org/grindr-api/messaging/conversations) and its [checked-in API contract](../lib/openapi.json) also document the `/v3/inbox` alias and the `/v1` and `/v2` lookups by conversation ID. The Inbox response provides paginated conversation entries. Its filters include unread, favourites, chemistry, Right Now, online, distance and position. None selects pending requests or first contacts.

The [conversation model](../../src/lib/model/messaging/conversations.ts) has participant IDs, a last-activity time, unread count, preview and conversation flags. The fuller documented payload adds the preview’s `senderId`, which identifies the sender of the previewed message, plus `context` and `smartLabel`, both null in every observed response. It exposes no initiator, prior-reply flag, request status or accept/decline action. `partial_conversation_v1` describes a reduced payload, including results beyond the full-entry limit for certain paid filters; a null preview can also follow an unsent message. Neither identifies a request. The Interest API’s `hasChatted` appears on tap and view profiles, not Inbox participants. Those lists do not cover every sender and the boolean does not encode request state.

When a message arrives from another profile, the [Inbox state](../../src/lib/chat/conversations-state.svelte.ts) updates unread and preview data. If the conversation ID is missing locally, it refreshes the ordinary Inbox to find it. A missing row may be unloaded or filtered out, so this event cannot establish first contact. [Messages](../../src/lib/model/messaging/messages.ts) do have `senderId` and timestamps, but classifying from paginated, potentially deleted message history would only produce an inferred “unreplied” view, with no server acceptance state. [Grindr’s ordinary chat guide](https://help.grindr.com/hc/en-us/articles/1500008680921-Chatting-with-other-profiles) describes direct messages in the main Inbox.

[Right Now chat requests](https://help.grindr.com/hc/en-us/articles/27411680066323-Right-Now) are real and server-side. The observed contract has a separate `GET /v1/rightnow/requests/inbox`, a sent-requests listing, and an accept/reject update keyed by request ID. The received queue belongs to the caller’s Right Now post; hidden posts’ requests are omitted and expired posts’ received requests are gone. Accepting creates a chat message and reveals the post author to the sender. The `RightNowRequest` chat message records that acceptance; it is not a pending request. This supports a separately labelled Right Now Requests feature, not a general Inbox Requests tab.

Scope: the app source, the checked-in observed API contract, and official help articles. No live account traffic or unpublished experiments were inspected.
