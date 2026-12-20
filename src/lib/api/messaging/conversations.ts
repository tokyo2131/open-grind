import z from "zod";

import { accountEpoch } from "#lib/api/account-caches.ts";
import { fetchRest } from "#lib/api/transport.ts";
import { readReceiptSharingAllowed } from "#lib/app-data/preferences.svelte.ts";
import { purgeSavedChats } from "#lib/chat/saved-chat-history.ts";
import {
	type Conversation,
	conversationEntrySchema,
} from "#lib/model/messaging/conversations.ts";
import { arrayOfKnownVariants } from "#lib/model/tolerance.ts";

const conversationsSchema = z.object({
	entries: arrayOfKnownVariants({
		variants: conversationEntrySchema,
		label: "inbox",
	}),
	nextPage: z.number().nullable(),
});

export type InboxFilterRequest = {
	unreadOnly: boolean;
	favoritesOnly: boolean;
	rightNowOnly: boolean;
	onlineNowOnly: boolean;
	chemistryOnly?: boolean;
	distanceMeters: number | null;
	positions: number[];
};

export async function getConversations({
	page = 1,
	filters = null,
}: { page?: number; filters?: InboxFilterRequest | null } = {}) {
	const conversations = await fetchRest(
		"/v4/inbox?" + new URLSearchParams({ page: String(page) }).toString(),
		{ method: "POST", ...(filters ? { body: filters } : {}) },
	).then((res) => res.jsonParsed(conversationsSchema));
	return conversations;
}

export async function markConversationAsRead({
	conversationId,
	messageId = "0:00000000-0000-0000-0000-000000000000",
}: {
	conversationId: string;
	messageId?: string;
}) {
	if (!readReceiptSharingAllowed()) return;
	return await fetchRest(
		`/v4/chat/conversation/${conversationId}/read/${messageId}`,
		{ method: "POST" },
	).then((res) => res.assertOk());
}

export async function deleteConversationForMe({
	conversationId,
}: {
	conversationId: Conversation["data"]["conversationId"];
}) {
	const epoch = accountEpoch();
	await fetchRest(`/v4/chat/conversation/${conversationId}`, {
		method: "DELETE",
	}).then((res) => res.assertOk());
	void purgeSavedChats([conversationId], epoch);
}

export async function setConversationPinned({
	conversationId,
	pinned,
}: {
	conversationId: Conversation["data"]["conversationId"];
	pinned: boolean;
}) {
	return await fetchRest(
		`/v4/chat/conversation/${conversationId}/${pinned ? "pin" : "unpin"}`,
		{ method: "POST" },
	).then((res) => res.assertOk());
}

export async function setConversationMuted({
	conversationId,
	muted,
}: {
	conversationId: Conversation["data"]["conversationId"];
	muted: boolean;
}) {
	return await fetchRest(
		`/v1/push/conversation/${conversationId}/${muted ? "mute" : "unmute"}`,
		{ method: "POST" },
	).then((res) => res.assertOk());
}
