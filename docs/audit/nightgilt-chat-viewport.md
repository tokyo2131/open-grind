# Chat viewport changes (§9.04, §9.05)

When the keyboard changes the message viewport in the same frame that the
floating composer grows or shrinks, preserve the reader's position at
the visible edge above the composer. The scroll adjustment uses both
changes once; the existing newest-message behavior is unchanged.

- Regression: simulate a viewport shrinking from 700px to 400px while the
  composer grows by 40px. Require the bottom visible message coordinates
  to stay at 1200px, then verify the original offset returns on closing.
  Before the correction the bottom visible edge moved to 1160px.
- Coverage: `src/routes/(protected)/chat/[conversationId]/messages/ConversationMessages.svelte.test.ts:596`
  models browser scroll clamping and ResizeObserver scheduling.
- Native verification still required: in an iPhone conversation while
  reading history, open or dismiss the keyboard while expanding or clearing
  a quote/multiline draft. Verify the same message stays at the visible
  edge unless the scroll range clamps; separately confirm the newest
  message remains pinned when already at the bottom.
