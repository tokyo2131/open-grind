# Hide conversations from Inbox (register §9)

Hide from Inbox is available in the desktop row menu and mobile selection toolbar. The Hidden conversations button opens a separate local list, including chats outside the loaded Inbox pages, and can show each chat in the Inbox again.

This does not delete, archive, block, mute, mark read, or change notification delivery. The local preference stores only the account identifier and hidden chat identifiers and labels, never messages or previews. It is scoped to the signed-in account and cleared with other account preferences on sign-out. A failed write leaves the Inbox unchanged.

Evidence: `src/routes/(protected)/chat/ConversationsList.svelte.test.ts:1`, `src/routes/(protected)/chat/ConversationsSelectionBar.svelte.test.ts:1`, and `src/lib/app-data/preferences.svelte.test.ts:1`. Physical iPhone long-press and live APNs delivery were not exercised by these tests.
