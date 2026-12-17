import { beforeEach, expect, it, vi } from "vitest";

import { savedChatHistory } from "./saved-chat-history";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

beforeEach(() => {
	invoke
		.mockReset()
		.mockImplementation((command: string) =>
			Promise.resolve(
				command === "chat_archive_open_thread"
					? "bound-thread-ticket"
					: null,
			),
		);
});

it("erases only one ticket-bound local conversation with no archive reads or opt-in change", async () => {
	await expect(
		savedChatHistory.eraseThread("2:42", () => true),
	).resolves.toBe(true);
	expect(invoke.mock.calls).toEqual([
		["chat_archive_open_thread", { conversationId: "2:42", visible: true }],
		[
			"chat_archive_replace_thread",
			{
				ticket: "bound-thread-ticket",
				revision: 1,
				visible: false,
				rows: [],
			},
		],
		["chat_archive_close_thread", { ticket: "bound-thread-ticket" }],
	]);
});

it("does not erase after a delayed native ticket returns to an old dialog", async () => {
	let allowed = true;
	invoke.mockImplementationOnce(() => {
		allowed = false;
		return Promise.resolve("bound-thread-ticket");
	});
	await expect(
		savedChatHistory.eraseThread("2:42", () => allowed),
	).resolves.toBeUndefined();
	expect(invoke.mock.calls.map(([command]) => command)).toEqual([
		"chat_archive_open_thread",
		"chat_archive_close_thread",
	]);
});

it("does not report success when native storage refuses erasure", async () => {
	invoke.mockImplementation((command: string) => {
		if (command === "chat_archive_open_thread")
			return Promise.resolve("bound-thread-ticket");
		if (command === "chat_archive_replace_thread")
			return Promise.reject(new Error("locked"));
		return Promise.resolve(null);
	});
	await expect(
		savedChatHistory.eraseThread("2:42", () => true),
	).rejects.toThrow("locked");
	expect(invoke).toHaveBeenLastCalledWith("chat_archive_close_thread", {
		ticket: "bound-thread-ticket",
	});
});
