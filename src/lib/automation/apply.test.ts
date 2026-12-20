import { afterEach, describe, expect, it, vi } from "vitest";

const { blockUser, sendTap, setConversationMuted } = vi.hoisted(() => ({
	blockUser: vi.fn(() => Promise.resolve()),
	sendTap: vi.fn(() => Promise.resolve({ isMutual: false })),
	setConversationMuted: vi.fn(() => Promise.resolve()),
}));

vi.mock("#lib/api/browse/blocks.ts", () => ({ blockUser }));
vi.mock("#lib/api/interest/taps.ts", () => ({ sendTap }));
vi.mock("#lib/api/messaging/conversations.ts", () => ({
	setConversationMuted,
}));

import type { ApiResponseMessage } from "#lib/model/messaging/messages.ts";
import { applyIncomingAutomation } from "./apply";
import { upsertAutomationRule } from "./rules";

afterEach(() => {
	localStorage.clear();
	vi.clearAllMocks();
});

function textMessage(
	overrides: Partial<ApiResponseMessage> = {},
): ApiResponseMessage {
	return {
		type: "Text",
		body: { text: "buy crypto now" },
		messageId: "m1",
		conversationId: "1:2",
		senderId: 2,
		timestamp: 1,
		unsent: false,
		reactions: [],
		dynamic: false,
		chat1Type: null,
		replyPreview: null,
		...overrides,
	} as ApiResponseMessage;
}

describe("applyIncomingAutomation", () => {
	it("blocks a sender whose message matches a keyword rule", async () => {
		upsertAutomationRule({
			enabled: true,
			name: "Block crypto",
			triggers: ["message_received"],
			keywords: "crypto",
			actions: ["block"],
		});
		await applyIncomingAutomation({
			message: textMessage(),
			ourProfileId: 1,
		});
		expect(blockUser).toHaveBeenCalledExactlyOnceWith({ profileId: 2 });
	});

	it("ignores our own messages", async () => {
		upsertAutomationRule({
			enabled: true,
			name: "Block crypto",
			triggers: ["message_received"],
			keywords: "crypto",
			actions: ["block"],
		});
		await applyIncomingAutomation({
			message: textMessage({ senderId: 1 }),
			ourProfileId: 1,
		});
		expect(blockUser).not.toHaveBeenCalled();
	});
});
