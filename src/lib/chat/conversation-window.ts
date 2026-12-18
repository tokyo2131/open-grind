import {
	getConversations,
	type InboxFilterRequest,
} from "#lib/api/messaging/conversations.ts";
import type { Conversation } from "#lib/model/messaging/conversations.ts";

const MAX_PAGES = 100;

/** Page numbers are monotonic. A broken continuation is not a confirmed end. */
export function nextInboxPage(
	current: number,
	next: number | null,
): number | null {
	return next !== null && Number.isSafeInteger(next) && next > current
		? next
		: null;
}

export function uniqueInboxRows(rows: readonly Conversation[]): Conversation[] {
	const seen = new Set<string>();
	return rows.filter(({ data: { conversationId } }) => {
		if (seen.has(conversationId)) return false;
		seen.add(conversationId);
		return true;
	});
}

export function uniqueInboxPage<T extends { entries: Conversation[] }>(
	result: T,
): T {
	return { ...result, entries: uniqueInboxRows(result.entries) };
}

export async function fetchConversationWindow({
	oldestLoadedTs,
	filters = null,
}: {
	oldestLoadedTs: number;
	filters?: InboxFilterRequest | null;
}): Promise<{
	fetched: Map<string, Conversation>;
	windowFloor: number;
	nextPage: number | null;
}> {
	const fetched = new Map<string, Conversation>();
	let windowFloor = Number.POSITIVE_INFINITY;
	let page: number | null = 1;
	for (let guard = 0; page !== null && guard < MAX_PAGES; guard++) {
		const currentPage: number = page;
		const result = await getConversations({ page: currentPage, filters });
		for (const entry of result.entries) {
			const { conversationId, lastActivityTimestamp } = entry.data;
			if (fetched.has(conversationId)) continue;
			fetched.set(conversationId, entry);
			windowFloor = Math.min(windowFloor, lastActivityTimestamp);
		}
		page = nextInboxPage(currentPage, result.nextPage);
		if (page === null) {
			// Treat only an explicit end as complete. An unreliable chain
			// can add fresh rows, but must not delete existing ones.
			windowFloor =
				result.nextPage === null
					? Number.NEGATIVE_INFINITY
					: Number.POSITIVE_INFINITY;
			break;
		}
		if (windowFloor <= oldestLoadedTs) break;
	}
	return { fetched, windowFloor, nextPage: page };
}
