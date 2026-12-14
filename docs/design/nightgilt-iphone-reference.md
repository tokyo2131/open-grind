# Nightgilt iPhone reference

Reference: Ben’s three-panel image selected on 14 December at 03:00 UTC and confirmed at 05:47 UTC. The object of review is the running UI, not a standalone mock-up.

| Surface | Visual anchor | Preserve |
| --- | --- | --- |
| Navigation | Four equal-width tabs, near-black solid rail, yellow selected label and underline. Browse, Activity, Inbox, You. | Right Now, taps and views remain reachable under Activity. Unread indicators, keyboard focus and safe area remain functional. Native glass is an explicit appearance option, not the reference default. |
| Browse | Top action row, big Nearby heading with a small yellow double slash, three photo columns and name/distance in a shadow at the foot. | Existing grid data, paging, status, scroll position, location controls and complete filter sheet. Keep real square tiles as previously requested. |
| Profile | Large photo above a yellow divider, bold name and age and clear inline Message and Tap actions. | Existing photo gestures, tap behaviour, account state, accessibility and all profile sections. Never expose private album thumbnails without permission. |
| Inbox | Bold heading, restrained yellow detail, search above real conversation rows. | Existing conversations, unread counts, previews, inbox filters, pagination, selection and deletion confirmation. Search in this pass covers loaded conversations only. |
| Unsupported data | The reference shows an Inbox Requests segment and unshared album teasers. | Open Grind main at `7f0c66eb35b468ad269bbcf03b55ce68da512c09` supports chat history, not an Inbox requests queue. Right Now requests are separate. Do not derive a requests count from unread conversations. |

Default reference palette: background #0c0c0b, accent #ffda32, content colours from the existing contrast-aware theme. Saved custom palettes, platform fallbacks and PIN rules are unchanged. Never treat a browser rendering as evidence of UIKit rendering. Do not ship another build based on a screenshot alone.

The iPhone profile’s Private albums section loads the latest page only when expanded. It lists viewable, indefinite shares sent by that profile in the matching conversation, without thumbnail URLs. Opening an album requires a fresh permission response. Temporary and older shares remain in their existing chat.
