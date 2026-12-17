import { beforeEach, describe, expect, it, vi } from "vitest";

const getConversationsMock = vi.hoisted(() => vi.fn());
const onIncomingMessage = vi.fn();

vi.mock("$app/state", () => ({ page: { route: { id: "/(protected)/chat" } } }));
vi.mock("#lib/api/messaging/conversations.ts", () => ({
	getConversations: getConversationsMock,
	markConversationAsRead: vi.fn(() => Promise.resolve()),
	deleteConversationForMe: vi.fn(() => Promise.resolve()),
	setConversationPinned: vi.fn(() => Promise.resolve()),
	setConversationMuted: vi.fn(() => Promise.resolve()),
}));
vi.mock("#lib/util/reconcile.ts", () => ({
	reconciler: { subscribe: () => vi.fn() },
}));
vi.mock("#lib/ws.svelte.ts", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/ws.svelte.ts")>()),
	ws: { on: () => Promise.resolve(vi.fn()) },
}));

import { runningOn } from "#lib/test/platform.ts";
import { ConversationsState } from "./conversations-state.svelte";
import {
	conversation,
	entryFor,
	OUR_ID,
	settled,
} from "./conversations-test-helpers";

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	runningOn("android");
});

describe("Inbox malformed pagination", () => {
	it("deduplicates entries in a page and keeps its first copy", async () => {
		getConversationsMock.mockResolvedValueOnce({
			entries: [
				conversation("a:1", 2000, { unreadCount: 1 }),
				conversation("a:1", 1000, { unreadCount: 9 }),
			],
			nextPage: null,
		});
		const state = new ConversationsState({
			ourProfileId: OUR_ID,
			onIncomingMessage,
		});
		await settled(state);
		expect(state.entries.map((entry) => entry.data.conversationId)).toEqual(
			["a:1"],
		);
		expect(entryFor(state, "a:1").data.unreadCount).toBe(1);
		await state.destroy();
	});

	it("does not refetch a repeated or backwards continuation", async () => {
		getConversationsMock.mockResolvedValueOnce({
			entries: [conversation("a:1", 2000)],
			nextPage: 2,
		});
		const state = new ConversationsState({
			ourProfileId: OUR_ID,
			onIncomingMessage,
		});
		await settled(state);
		getConversationsMock.mockResolvedValue({
			entries: [conversation("b:2", 1000), conversation("b:2", 900)],
			nextPage: 2,
		});
		await state.paging.run();
		await state.paging.run();
		expect(state.nextPage).toBeNull();
		expect(getConversationsMock).toHaveBeenCalledTimes(2);
		expect(state.entries.map((entry) => entry.data.conversationId)).toEqual(
			["a:1", "b:2"],
		);
		await state.destroy();
	});

	it("keeps previously loaded conversations when refresh finds a broken page chain", async () => {
		getConversationsMock.mockResolvedValueOnce({
			entries: [conversation("a:1", 5000), conversation("b:2", 1000)],
			nextPage: null,
		});
		const state = new ConversationsState({
			ourProfileId: OUR_ID,
			onIncomingMessage,
		});
		await settled(state);
		getConversationsMock
			.mockResolvedValueOnce({
				entries: [conversation("c:3", 4000)],
				nextPage: 2,
			})
			.mockResolvedValue({
				entries: [conversation("d:4", 2000)],
				nextPage: 1,
			});
		await state.refresh();
		expect(getConversationsMock).toHaveBeenCalledTimes(3);
		expect(state.nextPage).toBeNull();
		expect(state.entries.map((entry) => entry.data.conversationId)).toEqual(
			["a:1", "c:3", "d:4", "b:2"],
		);
		await state.destroy();
	});
});
