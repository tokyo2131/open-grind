import { beforeEach, describe, expect, it, vi } from "vitest";

const { getConversationMock, reconcileHandlers } = vi.hoisted(() => ({
	getConversationMock: vi.fn(),
	reconcileHandlers: [] as (() => void | Promise<void>)[],
}));

vi.mock("#lib/api/error-toast.ts", () => ({ showErrorToast: vi.fn() }));
vi.mock("#lib/app-data/preferences.svelte.ts", () => ({
	preferencesSnapshot: () => ({ quietHours: null }),
	getPreferences: () => Promise.resolve({ revealMessageRead: true }),
}));
vi.mock("#lib/api/messaging/conversations.ts", () => ({
	markConversationAsRead: vi.fn(() => Promise.resolve()),
}));
vi.mock("#lib/util/reconcile.ts", () => ({
	reconciler: {
		subscribe(handler: () => void | Promise<void>) {
			reconcileHandlers.push(handler);
			return vi.fn();
		},
	},
}));
vi.mock("./messages", () => ({ getConversation: getConversationMock }));
vi.mock("#lib/ws.svelte.ts", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/ws.svelte.ts")>()),
	ws: { on: () => Promise.resolve(vi.fn()) },
}));

import { Drafts } from "#lib/chat/drafts.svelte.ts";
import { runningOn } from "#lib/test/platform.ts";
import { ConversationState } from "./conversation-state.svelte";

const CONVERSATION_ID = "1:2";
const OUR_ID = 1;

beforeEach(() => {
	runningOn("windows");
});

const profile = {
	distance: null,
	mediaHash: null,
	name: "Peer",
	onlineUntil: null,
	profileId: 2,
	showDistance: false,
};

const message = (messageId: string, timestamp: number) => ({
	messageId,
	conversationId: CONVERSATION_ID,
	senderId: OUR_ID,
	timestamp,
	unsent: false,
	reactions: [],
	type: "Text" as const,
	body: { text: messageId },
});

const olderPage = {
	messages: [message("m0", 500)],
	profile,
	pageKey: null,
	lastReadTimestamp: null,
};

const flush = () => new Promise((r) => setTimeout(r, 0));

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});
	return { promise, resolve };
}

async function withOlderPage() {
	getConversationMock.mockResolvedValue({
		messages: [message("m2", 2000), message("m1", 1000)],
		profile,
		pageKey: "page-2",
		lastReadTimestamp: null,
	});
	const state = new ConversationState({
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
	await flush();
	getConversationMock.mockResolvedValue(olderPage);
	return state;
}

const snapshot = (state: ConversationState) => ({
	messageIds: state.messages.map((m) => m.messageId),
	pageKey: state.pageKey,
	loadingMore: state.loadingMore,
});

describe("ConversationState paging", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		reconcileHandlers.length = 0;
	});

	it("lands the page and clears loading only inside the commit", async () => {
		const state = await withOlderPage();
		const snapshots: ReturnType<typeof snapshot>[] = [];
		const commit = vi.fn((apply: () => void) => {
			snapshots.push(snapshot(state));
			apply();
			snapshots.push(snapshot(state));
		});

		await state.loadMore({ commit });

		expect(commit).toHaveBeenCalledTimes(1);
		expect(snapshots).toEqual([
			{ messageIds: ["m2", "m1"], pageKey: "page-2", loadingMore: true },
			{
				messageIds: ["m2", "m1", "m0"],
				pageKey: null,
				loadingMore: false,
			},
		]);
	});

	it("lands the page without a commit", async () => {
		const state = await withOlderPage();

		await state.loadMore();

		expect(snapshot(state)).toEqual({
			messageIds: ["m2", "m1", "m0"],
			pageKey: null,
			loadingMore: false,
		});
	});

	it("lets a quote jump await the older page a scroll started", async () => {
		const state = await withOlderPage();
		const page = deferred<typeof olderPage>();
		getConversationMock.mockReturnValueOnce(page.promise);
		const commit = vi.fn((apply: () => void) => apply());
		const scrollLoad = state.loadMore({ commit });
		const afterJumpLoad = vi.fn(() => snapshot(state));
		const quoteLoad = state.loadMore().then(afterJumpLoad);

		await flush();
		expect(getConversationMock).toHaveBeenCalledTimes(2);
		expect(afterJumpLoad).not.toHaveBeenCalled();

		page.resolve(olderPage);
		await Promise.all([scrollLoad, quoteLoad]);
		expect(commit).toHaveBeenCalledTimes(1);
		expect(afterJumpLoad).toHaveReturnedWith({
			messageIds: ["m2", "m1", "m0"],
			pageKey: null,
			loadingMore: false,
		});
	});

	it("waits to reconcile until an older page has landed", async () => {
		const state = await withOlderPage();
		const page = deferred<typeof olderPage>();
		getConversationMock.mockResolvedValue({
			messages: [message("m2", 2000), message("m1", 1000)],
			profile,
			pageKey: "page-2",
			lastReadTimestamp: null,
		});
		getConversationMock.mockReturnValueOnce(page.promise);

		const loading = state.loadMore();
		await flush();
		expect(state.loadingMore).toBe(true);

		const reconcile = reconcileHandlers[0]?.();
		await flush();

		expect(state.refreshing).toBe(false);
		expect(getConversationMock).toHaveBeenCalledTimes(2);

		page.resolve(olderPage);
		await loading;
		await reconcile;
		await vi.waitFor(() =>
			expect(getConversationMock).toHaveBeenCalledTimes(3),
		);

		expect(state.messages.map((m) => m.messageId)).toEqual([
			"m2",
			"m1",
			"m0",
		]);
	});

	it("skips the commit when the conversation closes mid-fetch", async () => {
		const state = await withOlderPage();
		const page = deferred<typeof olderPage>();
		getConversationMock.mockReturnValue(page.promise);
		const commit = vi.fn();

		const loading = state.loadMore({ commit });
		state.destroy();
		page.resolve(olderPage);
		await loading;

		expect(commit).not.toHaveBeenCalled();
		expect(state.pageKey).toBe("page-2");
	});
});
