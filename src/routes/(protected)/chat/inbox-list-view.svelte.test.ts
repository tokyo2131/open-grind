// @vitest-environment jsdom

import { describe, expect, it } from "vitest";

import type { ConversationsState } from "#lib/chat/conversations-state.svelte.ts";
import type { LocalHiddenInbox } from "#lib/chat/local-hidden-inbox.svelte.ts";
import type { Conversation } from "#lib/model/messaging/conversations.ts";
import { InboxListView } from "./inbox-list-view.svelte.ts";

function conversation({
	id,
	senderId,
	favorite = false,
}: {
	id: string;
	senderId: number;
	favorite?: boolean;
}): Conversation {
	return {
		type: "full_conversation_v1",
		data: {
			conversationId: id,
			name: id,
			participants: [],
			lastActivityTimestamp: 1,
			unreadCount: 1,
			preview: { type: "Text", text: "hey", senderId },
			muted: false,
			pinned: false,
			favorite,
			rightNow: "NOT_ACTIVE",
			hasUnreadThrob: false,
		},
	};
}

describe("InboxListView request split", () => {
	it("puts unreplied incoming chats in Requests and keeps the rest in Chats", () => {
		const conversations = {
			ourProfileId: 1,
			entries: [
				conversation({ id: "request", senderId: 2 }),
				conversation({ id: "chat", senderId: 1 }),
				conversation({ id: "favorite", senderId: 2, favorite: true }),
			],
		} as unknown as ConversationsState;
		const hidden = { entries: [] } as unknown as LocalHiddenInbox;
		const list = new InboxListView(conversations, hidden);

		expect(list.tabEntries.map(({ data }) => data.conversationId)).toEqual([
			"chat",
			"favorite",
		]);

		list.inboxView = "requests";
		expect(list.tabEntries.map(({ data }) => data.conversationId)).toEqual([
			"request",
		]);
	});
});
