import { foldSearchText } from "#lib/chat/conversation-search.ts";
import { savedChatHistory } from "#lib/chat/saved-chat-history.ts";

export async function savedSearchHits({
	query,
	conversationIds,
	cancelled,
}: {
	query: string;
	conversationIds: readonly string[];
	cancelled: () => boolean;
}): Promise<Set<string>> {
	if (!query) return new Set();
	if (!(await savedChatHistory.consent())) return new Set();
	const hits = new Set<string>();
	for (const conversationId of conversationIds) {
		if (cancelled()) return hits;
		const rows = await savedChatHistory.read(
			conversationId,
			() => !cancelled(),
		);
		if (rows?.some((row) => foldSearchText(row.text).includes(query))) {
			hits.add(conversationId);
		}
	}
	return hits;
}
