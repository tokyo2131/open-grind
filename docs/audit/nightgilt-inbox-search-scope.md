# §08.08 — Inbox search scope

The iPhone Inbox describes what will be searched before the user types: loaded conversation names and latest message text previews, not full chat history. A query only matches visible conversations. Hidden conversations can still be managed when search is cleared; the search result view does not render that dialog or its entry point. Account reset clears the query. Loaded-conversation counts are not shown until the hidden-conversation policy has loaded successfully.

Search uses the existing in-memory conversation list and case/accent-insensitive matching. The existing “Load older conversations” button can load more service pages; it does not send the query. No message bodies or search terms are added to local storage, no new endpoints are called, and this is not a persistent local chat database or a substitute for in-thread search.

Tests render the actual iPhone Inbox under a controlled account fixture and exercise scope text, matching previews and names, excluding a hidden chat, exposing the hidden manager outside search, and clearing the transient query on account reset. Real-device VoiceOver remains unverified.
