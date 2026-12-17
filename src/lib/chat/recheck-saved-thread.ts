import {
	getConversationMessages,
	refreshMessagesById,
} from "#lib/api/messaging/messages.ts";
import { getProfile } from "#lib/api/users/profiles.ts";
import {
	type ArchiveText,
	confirmedSnapshotRows,
	recheckLoadedSavedRows,
	SAVED_TEXT_LIMIT,
	savedChatHistory,
	savedSearchCandidates,
	type SnapshotSource,
	verifiedSavedRows,
} from "./saved-chat-history";

export async function recheckSavedThread({
	conversationId,
	peerId,
	wanted,
	allowed,
}: {
	conversationId: string;
	peerId: number;
	wanted: readonly ArchiveText[];
	allowed: () => boolean;
}): Promise<ArchiveText[]> {
	if (!allowed() || wanted.length === 0) return [];
	const peer = await getProfile(peerId);
	if (!allowed() || peer.profileId !== peerId) return [];
	const current = await getConversationMessages({ conversationId });
	if (!allowed() || current.profile.profileId !== peerId) return [];
	return recheckLoadedSavedRows({
		wanted,
		recent: current.messages
			.filter((message) => message.conversationId === conversationId)
			.map((message) => ({ ...message, status: "sent" })),
		allowed,
		fetchOlder: async (messageIds) => {
			const answer = await refreshMessagesById({
				conversationId,
				messageIds,
			});
			return answer.messages
				.filter((message) => message.conversationId === conversationId)
				.map((message) => ({ ...message, status: "sent" }));
		},
	});
}

export async function searchSavedThread({
	conversationId,
	peerId,
	messages,
	search,
	allowed,
}: {
	conversationId: string;
	peerId: number;
	messages: () => readonly SnapshotSource[];
	search: string;
	allowed: () => boolean;
}): Promise<ArchiveText[] | undefined> {
	const rows = await savedChatHistory.read(conversationId, allowed);
	if (!allowed() || rows === undefined) return undefined;
	const initiallyLoaded = messages();
	const originallyLoaded = new Set(
		initiallyLoaded.map((row) => row.messageId),
	);
	const matched = await recheckSavedThread({
		conversationId,
		peerId,
		wanted: savedSearchCandidates(rows, initiallyLoaded, search),
		allowed,
	});
	if (!allowed()) return undefined;
	const enabled = await savedChatHistory.consent();
	if (!enabled || !allowed()) return undefined;
	const latestLoaded = messages();
	const stillLoaded = new Set(latestLoaded.map((row) => row.messageId));
	return savedSearchCandidates(
		matched.filter(
			(row) =>
				!originallyLoaded.has(row.messageId) ||
				stillLoaded.has(row.messageId),
		),
		latestLoaded,
		search,
	);
}

function stillCurrentRows(
	rows: readonly ArchiveText[],
	initial: readonly SnapshotSource[],
	live: readonly SnapshotSource[],
): ArchiveText[] {
	const initiallyLoaded = new Set(initial.map((row) => row.messageId));
	const loadedNow = new Set(live.map((row) => row.messageId));
	const current = new Set(
		verifiedSavedRows(rows, live).map((row) => row.messageId),
	);
	return rows.filter(({ messageId }) =>
		loadedNow.has(messageId)
			? current.has(messageId)
			: !initiallyLoaded.has(messageId),
	);
}

export async function saveVerifiedThread({
	conversationId,
	peerId,
	messages,
	allowed,
	retainExisting = false,
}: {
	conversationId: string;
	peerId: number;
	messages: () => readonly SnapshotSource[];
	allowed: () => boolean;
	retainExisting?: boolean;
}): Promise<boolean> {
	if (!allowed()) return false;
	if (retainExisting) {
		const result = await savedChatHistory.extend(
			conversationId,
			allowed,
			async (existing) => {
				const initial = messages();
				const present = new Set(initial.map((row) => row.messageId));
				const wanted = [...confirmedSnapshotRows(initial)];
				for (const row of existing) {
					if (present.has(row.messageId)) continue;
					present.add(row.messageId);
					wanted.push(row);
				}
				const rechecked = await recheckSavedThread({
					conversationId,
					peerId,
					wanted: wanted
						.toSorted((a, b) => b.timestamp - a.timestamp)
						.slice(0, SAVED_TEXT_LIMIT),
					allowed,
				});
				return allowed()
					? stillCurrentRows(rechecked, initial, messages())
					: [];
			},
		);
		return result === true;
	}
	const rows = await recheckSavedThread({
		conversationId,
		peerId,
		wanted: confirmedSnapshotRows(messages()),
		allowed,
	});
	if (!allowed()) return false;
	// A text can be removed locally during the earlier verification.
	const verified = verifiedSavedRows(rows, messages());
	return (
		verified.length > 0 &&
		(await savedChatHistory.save(conversationId, allowed, verified)) ===
			true
	);
}
