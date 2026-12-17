import { page } from "$app/state";
import { tick } from "svelte";

import { isAccountEpochCurrent } from "#lib/api/account-caches.ts";
import { focusIsLost } from "#lib/platform/reveal-keyboard-focus.ts";
import { leaveDeletedPages } from "#lib/util/deleted-pages.ts";
import type { ConversationsState } from "#lib/chat/conversations-state.svelte.ts";

export async function confirmInboxDelete({
	account,
	requested,
	conversations,
	exitSelection,
	focusRow,
	focusAfterLeaving,
}: {
	account: number;
	requested: string[];
	conversations: ConversationsState;
	exitSelection: () => void;
	focusRow: (id: string) => void;
	focusAfterLeaving: (id: string) => void;
}): Promise<void> {
	if (!isAccountEpochCurrent(account)) return;
	const opener = document.activeElement;
	const byKeyboard = opener?.matches(":focus-visible") === true;
	const fromPath = page.url.pathname;
	const keys = conversations.entries.map(({ data }) => data.conversationId);
	const ids = requested.filter((id) => keys.includes(id));
	exitSelection();
	if (ids.length === 0) return;

	const deleted = await conversations.deleteConversations(ids);
	if (!isAccountEpochCurrent(account) || deleted.length === 0) return;
	const leavesOpen = deleted.some((id) => id === page.params.conversationId);
	const first = keys.findIndex((id) => deleted.includes(id));
	const neighbor = conversations.entries.at(
		Math.min(first, conversations.entries.length - 1),
	)?.data.conversationId;
	const shouldFocus = byKeyboard && page.url.pathname === fromPath;
	if (shouldFocus && leavesOpen && neighbor) focusAfterLeaving(neighbor);
	leaveDeletedPages({
		pathnames: deleted.map((id) => `/chat/${id}`),
		parent: "/chat",
	});
	if (!shouldFocus || leavesOpen || !neighbor) return;
	await tick();
	if (document.activeElement === opener || focusIsLost()) focusRow(neighbor);
}
