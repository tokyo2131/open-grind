import { beforeEach, expect, it, vi } from "vitest";

const { invoke, getProfile, getCurrent, getById } = vi.hoisted(() => ({
	invoke: vi.fn<(name: string, args?: unknown) => Promise<unknown>>(),
	getProfile: vi.fn(),
	getCurrent: vi.fn(),
	getById: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("#lib/api/users/profiles.ts", () => ({ getProfile }));
vi.mock("#lib/api/messaging/messages.ts", () => ({
	getConversationMessages: getCurrent,
	refreshMessagesById: getById,
}));

import { saveVerifiedThread } from "./recheck-saved-thread";

const thread = "1:2";
const stored = { messageId: "older", timestamp: 2, text: "older text" };
const removed = { messageId: "removed", timestamp: 1, text: "do not keep" };
const draft = {
	messageId: "recent",
	timestamp: 3,
	type: "Text",
	status: "sent",
	unsent: false,
	body: { text: "recent text" },
	conversationId: thread,
};
const input = {
	conversationId: thread,
	peerId: 2,
	messages: () => [draft],
	allowed: () => true,
};

beforeEach(() => {
	vi.resetAllMocks();
	getProfile.mockResolvedValue({ profileId: 2 });
	getCurrent.mockResolvedValue({
		profile: { profileId: 2 },
		messages: [draft],
	});
	getById.mockResolvedValue({
		messages: [
			{ ...draft, ...stored, body: { text: stored.text } },
			{
				...draft,
				...removed,
				body: { text: removed.text },
				unsent: true,
			},
		],
	});
	invoke.mockImplementation((name) => {
		if (name === "chat_archive_open_thread")
			return Promise.resolve("same-ticket");
		if (name === "chat_archive_read_thread")
			return Promise.resolve([stored, removed]);
		return Promise.resolve(undefined);
	});
});

it("adds loaded texts without losing an older verified copy or restoring an unsent text", async () => {
	expect(await saveVerifiedThread({ ...input, retainExisting: true })).toBe(
		true,
	);
	expect(getById).toHaveBeenCalledExactlyOnceWith({
		conversationId: thread,
		messageIds: ["older", "removed"],
	});
	expect(
		invoke.mock.calls.filter(
			([name]) => name === "chat_archive_open_thread",
		),
	).toHaveLength(1);
	expect(invoke).toHaveBeenCalledWith("chat_archive_read_thread", {
		ticket: "same-ticket",
	});
	expect(invoke).toHaveBeenCalledWith("chat_archive_replace_thread", {
		ticket: "same-ticket",
		revision: 1,
		visible: true,
		rows: [
			{
				messageId: "recent",
				timestamp: 3,
				text: "recent text",
				kind: "Text",
				status: "sent",
				unsent: false,
			},
			{ ...stored, kind: "Text", status: "sent", unsent: false },
		],
	});
});

it("does not replace the existing copy if older texts cannot be rechecked", async () => {
	getById.mockRejectedValueOnce(new Error("offline fixture"));
	await expect(
		saveVerifiedThread({ ...input, retainExisting: true }),
	).rejects.toThrow("offline fixture");
	expect(
		invoke.mock.calls.some(
			([name]) => name === "chat_archive_replace_thread",
		),
	).toBe(false);
	expect(invoke).toHaveBeenCalledWith("chat_archive_close_thread", {
		ticket: "same-ticket",
	});
});

it("does not write after the chat view closes during recheck", async () => {
	let allowed = true;
	getById.mockImplementationOnce(() => {
		allowed = false;
		return Promise.resolve({ messages: [] });
	});
	expect(
		await saveVerifiedThread({
			...input,
			retainExisting: true,
			allowed: () => allowed,
		}),
	).toBe(false);
	expect(
		invoke.mock.calls.some(
			([name]) => name === "chat_archive_replace_thread",
		),
	).toBe(false);
});
