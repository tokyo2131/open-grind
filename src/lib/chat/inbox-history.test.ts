import { beforeEach, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({
	getConversationMessages: vi.fn(),
	refreshMessagesById: vi.fn(),
	getProfile: vi.fn(),
	searchSavedThread: vi.fn(),
	saveVerifiedThread: vi.fn(),
}));
vi.mock("#lib/api/messaging/messages.ts", () => api);
vi.mock("#lib/api/users/profiles.ts", () => api);
vi.mock("./recheck-saved-thread", () => api);
import {
	exportOwnInboxMatches,
	type HistoryThread,
	inboxHistoryThreads,
	saveInboxHistoryBatch,
	scanInboxHistory,
} from "./inbox-history";
const a: HistoryThread = { id: "7:123", peerId: 7, name: "First" };
const b: HistoryThread = { id: "8:123", peerId: 8, name: "Second" };
const message = (
	id: string,
	thread: HistoryThread,
	text: string,
	senderId = 123,
	unsent = false,
) => ({
	messageId: id,
	conversationId: thread.id,
	senderId,
	type: "Text",
	unsent,
	body: { text },
	timestamp: 1,
});
beforeEach(() => {
	vi.resetAllMocks();
	api.getProfile.mockImplementation((peerId: number) =>
		Promise.resolve({ profileId: peerId }),
	);
	api.getConversationMessages.mockImplementation(
		({
			conversationId,
			pageKey,
		}: {
			conversationId: string;
			pageKey?: string;
		}) => {
			const thread = conversationId === a.id ? a : b;
			return Promise.resolve({
				profile: { profileId: thread.peerId },
				messages: pageKey
					? []
					: [
							message(
								"own" + thread.peerId,
								thread,
								"Hello from me",
							),
							message(
								"peer" + thread.peerId,
								thread,
								"Hello from peer",
								thread.peerId,
							),
							message(
								"unsent",
								thread,
								"Hello removed",
								123,
								true,
							),
						],
			});
		},
	);
	api.refreshMessagesById.mockImplementation(
		({ conversationId }: { conversationId: string }) => {
			const thread = conversationId === a.id ? a : b;
			return Promise.resolve({
				messages: [
					message("own" + thread.peerId, thread, "Hello from me"),
					message(
						"peer" + thread.peerId,
						thread,
						"Hello from peer",
						thread.peerId,
					),
					message("unsent", thread, "Hello removed", 123, true),
					message("foreign", b, "Hello unrelated"),
				],
			});
		},
	);
});
it("selects only canonical current-account conversations", () => {
	expect(
		inboxHistoryThreads(
			[
				a,
				a,
				b,
				{ ...b, id: "01:123" },
				{ ...b, id: "8:9" },
				{ ...b, id: "123:123" },
			].map((thread) => ({
				data: { conversationId: thread.id, name: thread.name },
			})),
			123,
		),
	).toEqual([a, b]);
});
it("searches multiple threads and rechecks only visible confirmed text", async () => {
	const result = await scanInboxHistory({
		threads: [a, b],
		mode: "current",
		query: "hello",
		allowed: (thread) => thread.id !== b.id,
		progress: () => {},
	});
	expect(result.matches.map((row) => row.messageId)).toEqual([
		"own7",
		"peer7",
	]);
	expect(api.getConversationMessages).not.toHaveBeenCalledWith(
		expect.objectContaining({ conversationId: b.id }),
	);
});
it("never displays data from an account or thread invalidated mid-request", async () => {
	let live = true;
	api.getConversationMessages.mockImplementationOnce(() => {
		live = false;
		return Promise.resolve({
			profile: { profileId: 7 },
			messages: [message("own7", a, "Hello")],
		});
	});
	const result = await scanInboxHistory({
		threads: [a, b],
		mode: "current",
		query: "hello",
		allowed: () => live,
		progress: () => {},
	});
	expect(result.matches).toEqual([]);
	expect(api.refreshMessagesById).not.toHaveBeenCalled();
});
it("uses the existing verified local archive rather than trusting cached text", async () => {
	api.searchSavedThread.mockResolvedValue([
		{ messageId: "own7", timestamp: 1, text: "Hello" },
	]);
	const result = await scanInboxHistory({
		threads: [a],
		mode: "saved",
		query: "hello",
		allowed: () => true,
		progress: () => {},
	});
	expect(result.matches).toEqual([
		{ thread: a, messageId: "own7", timestamp: 1, text: "Hello" },
	]);
	expect(api.searchSavedThread).toHaveBeenCalledTimes(1);
});
it("exports only current own messages, without profile names or identifiers", async () => {
	const result = await scanInboxHistory({
		threads: [a, b],
		mode: "current",
		query: "hello",
		allowed: () => true,
		progress: () => {},
	});
	const data = await exportOwnInboxMatches(result.matches, 123, () => true);
	expect(data).toEqual([
		{ timestamp: 1, text: "Hello from me", thread: 1 },
		{ timestamp: 1, text: "Hello from me", thread: 2 },
	]);
});
it("does not export old text when the provider retracts it before export", async () => {
	const result = await scanInboxHistory({
		threads: [a],
		mode: "current",
		query: "hello",
		allowed: () => true,
		progress: () => {},
	});
	api.refreshMessagesById.mockResolvedValue({
		messages: [message("own7", a, "", 123, true)],
	});
	expect(
		await exportOwnInboxMatches(result.matches, 123, () => true),
	).toEqual([]);
});

it("saves recent confirmed text in eligible chats through the existing encrypted archive", async () => {
	api.saveVerifiedThread.mockResolvedValue(true);
	const result = await saveInboxHistoryBatch({
		threads: [a, b],
		allowed: (thread) => thread.id === a.id,
		progress: () => {},
	});
	expect(result).toEqual({ saved: 1, failed: 0 });
	expect(api.saveVerifiedThread).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			conversationId: a.id,
			peerId: a.peerId,
			retainExisting: true,
		}),
	);
});
