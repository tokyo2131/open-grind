# Quoted-message history during existing pagination (§09.09, §09.12)

When scrolling has already started loading an older page, a tap on a quote
can need that same page. The second action now awaits the first fetch and
its scroll-anchor commit. It does not start a duplicate request or report
an unchanged cursor before the older page arrives. Terminal and failed
loads still stop the bounded quote search.

Regression evidence: `src/routes/(protected)/chat/[conversationId]/conversation-state-paging.svelte.test.ts:150`
reproduces the early promise settlement on the original code, then verifies
one fetch, one original commit, and the older message present when the quote
load resolves. The quote-search tests independently cover focus and paging
bounds. The sentinel's existing scroll-anchor tests remain unchanged.

Pending on iPhone: open a quote whose target is in an older page while the
chat's history spinner is already showing. Confirm the correct bubble
receives focus after the page lands and pagination doesn't flash or jump.
