import { beforeEach, describe, expect, it, vi } from "vitest";

const { getConversationMock, sendMessageMock, messageSentHandlers } =
	vi.hoisted(() => ({
		getConversationMock: vi.fn(),
		sendMessageMock: vi.fn(),
		messageSentHandlers: [] as ((event: unknown) => void)[],
	}));

vi.mock("#lib/api/error-toast.ts", () => ({ showErrorToast: vi.fn() }));
vi.mock("#lib/app-data/preferences.svelte.ts", () => ({
	preferencesSnapshot: () => ({ quietHours: null }),
	getPreferences: () => Promise.resolve({ revealMessageRead: true }),
}));
vi.mock("#lib/api/messaging/conversations.ts", () => ({
	markConversationAsRead: vi.fn(() => Promise.resolve()),
}));
vi.mock("#lib/api/messaging/messages.ts", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("#lib/api/messaging/messages.ts")
	>()),
	reactToMessage: vi.fn(),
	sendMessage: sendMessageMock,
}));
vi.mock("#lib/util/reconcile.ts", () => ({
	reconciler: { subscribe: () => vi.fn() },
}));
vi.mock("./messages", () => ({ getConversation: getConversationMock }));
vi.mock("#lib/ws.svelte.ts", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/ws.svelte.ts")>()),
	ws: {
		on(eventType: string, _schema: unknown, handler: (e: unknown) => void) {
			if (eventType === "chat.v1.message_sent")
				messageSentHandlers.push(handler);
			return Promise.resolve(vi.fn());
		},
	},
}));

import { Drafts } from "#lib/chat/drafts.svelte.ts";
import { runningOn } from "#lib/test/platform.ts";
import type {
	Message,
	MessageDraft,
	OutboundMessage,
} from "#lib/model/messaging/messages.ts";
import { ConversationState } from "./conversation-state.svelte";

const CONVERSATION_ID = "1:2";
const OUR_ID = 1;
const PEER_ID = 2;

const profile = {
	distance: null,
	mediaHash: null,
	name: "Peer",
	onlineUntil: null,
	profileId: PEER_ID,
	showDistance: false,
};

const flush = () => new Promise((r) => setTimeout(r, 0));

function deferred<T>() {
	let resolve!: (value: T) => void;
	return {
		promise: new Promise<T>((res) => {
			resolve = res;
		}),
		resolve,
	};
}

function outbound(text: string): MessageDraft {
	const message = { type: "Text", body: { text } } as unknown as Message;
	return {
		outbound: message as unknown as OutboundMessage,
		optimistic: message,
	};
}

function peer(messageId: string, timestamp: number) {
	return {
		messageId,
		conversationId: CONVERSATION_ID,
		senderId: PEER_ID,
		timestamp,
		unsent: false,
		reactions: [],
		type: "Text",
		body: { text: messageId },
	};
}

function create() {
	return new ConversationState({
		conversationId: CONVERSATION_ID,
		ourProfileId: OUR_ID,
		conversations: {
			setActive: vi.fn(() => vi.fn()),
			getCachedConversation: vi.fn(() => undefined),
			setCachedConversation: vi.fn(),
			updatePreview: vi.fn(),
			markRead: vi.fn(),
			ensureLoaded: vi.fn(),
			remove: vi.fn(() => ({ revert: vi.fn() })),
			drafts: new Drafts(),
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
		} as any,
	});
}

beforeEach(() => {
	runningOn("windows");
	vi.clearAllMocks();
	messageSentHandlers.length = 0;
	vi.spyOn(console, "error").mockImplementation(() => {});
	getConversationMock.mockResolvedValue({
		messages: [],
		profile,
		pageKey: null,
		lastReadTimestamp: null,
	});
});

describe("ConversationState live inserts", () => {
	it("keeps a peer reply that arrives while our send is still pending", async () => {
		sendMessageMock.mockImplementation(() => deferred().promise);
		const state = create();
		await flush();

		state.send([outbound("a")]);
		const optimisticTimestamp = state.messages[0]!.timestamp;
		messageSentHandlers[0]?.({
			payload: peer("peer-1", optimisticTimestamp - 1),
		});

		expect(state.messages).toHaveLength(2);
		expect(state.messages[0]!.status).toBe("pending");
		expect(state.messages[1]!.messageId).toBe("peer-1");
	});

	it("keeps a peer reply that arrives after a send failed on a fast clock", async () => {
		sendMessageMock.mockRejectedValue(new Error("offline"));
		const state = create();
		await flush();

		state.send([outbound("a")]);
		await flush();
		const failedTimestamp = state.messages[0]!.timestamp;
		messageSentHandlers[0]?.({
			payload: peer("peer-1", failedTimestamp - 1),
		});

		expect(state.messages.map((m) => m.messageId)).toContain("peer-1");
	});

	it("still ignores a replay older than the newest server message", async () => {
		getConversationMock.mockResolvedValue({
			messages: [{ ...peer("m1", 5000), senderId: OUR_ID }],
			profile,
			pageKey: null,
			lastReadTimestamp: null,
		});
		const state = create();
		await flush();

		messageSentHandlers[0]?.({ payload: peer("old", 4000) });

		expect(state.messages.map((m) => m.messageId)).toEqual(["m1"]);
	});
});
