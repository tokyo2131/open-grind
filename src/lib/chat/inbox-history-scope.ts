import { conversationIdFor } from "./conversation-id";
import type { ArchiveText } from "./saved-chat-history";

export const HISTORY_BATCH = 20;
export const HISTORY_MATCH_LIMIT = 200;

export type HistoryThread = { id: string; peerId: number; name: string };
export type HistoryMatch = ArchiveText & { thread: HistoryThread };
export type HistoryMode = "current" | "saved";

export function inboxHistoryThreads(
	entries: readonly { data: { conversationId: string; name: string } }[],
	owner: number,
): HistoryThread[] {
	if (!Number.isSafeInteger(owner) || owner <= 0) return [];
	const seen = new Set<string>();
	return entries.flatMap(({ data }) => {
		const ids = data.conversationId.split(":").map(Number);
		if (
			ids.length !== 2 ||
			ids.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
			!ids.includes(owner)
		)
			return [];
		const peerId = ids.find((id) => id !== owner);
		if (
			!peerId ||
			conversationIdFor({ profileId: peerId, ourProfileId: owner }) !==
				data.conversationId ||
			seen.has(data.conversationId)
		)
			return [];
		seen.add(data.conversationId);
		return [{ id: data.conversationId, peerId, name: data.name }];
	});
}

export function downloadInboxHistory(prepared: string) {
	const href = URL.createObjectURL(
		new Blob([prepared], { type: "application/json" }),
	);
	const link = document.createElement("a");
	link.href = href;
	link.download = "nightgilt-own-messages.json";
	document.body.append(link);
	link.click();
	link.remove();
	window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}
