import { describe, expect, it } from "vitest";

import type { Conversation } from "#lib/model/messaging/conversations.ts";
import { isInboxRequest } from "./inbox-requests";

function conversation(
	overrides: Partial<Conversation["data"]> = {},
): Conversation {
	return {
		type: "full_conversation_v1",
		data: {
			conversationId: "1:2",
			name: "Alex",
			participants: [],
			lastActivityTimestamp: 1,
			unreadCount: 1,
			preview: { type: "Text", text: "hey", senderId: 2 },
			muted: false,
			pinned: false,
			favorite: false,
			rightNow: "NOT_ACTIVE",
			hasUnreadThrob: false,
			...overrides,
		},
	};
}

describe("isInboxRequest", () => {
	it("treats an incoming last message as a request", () => {
		expect(isInboxRequest(conversation(), 1)).toBe(true);
	});

	it("keeps chats we last wrote in the main inbox", () => {
		expect(
			isInboxRequest(
				conversation({
					preview: { type: "Text", text: "on my way", senderId: 1 },
				}),
				1,
			),
		).toBe(false);
	});

	it("keeps favourites and pins in the main inbox", () => {
		expect(isInboxRequest(conversation({ favorite: true }), 1)).toBe(false);
		expect(isInboxRequest(conversation({ pinned: true }), 1)).toBe(false);
	});

	it("keeps a chat we have already answered in the main inbox", () => {
		expect(isInboxRequest(conversation(), 1, true)).toBe(false);
	});

	it("does not hide a conversation whose preview has no sender", () => {
		expect(
			isInboxRequest(
				conversation({ preview: { type: "Text", text: "hey" } }),
				1,
			),
		).toBe(false);
	});
});
