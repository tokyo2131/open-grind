// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toastMock } = vi.hoisted(() => ({
	toastMock: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("svelte-sonner", () => ({ toast: toastMock }));
vi.mock("#lib/haptics.ts", () => ({
	hapticsAvailable: () => true,
	playHaptic: vi.fn(),
}));

import { apiResponseMessageSchema } from "#lib/model/messaging/messages.ts";
import { resetPlatform, runningOn } from "#lib/test/platform.ts";
import { MESSAGE_JUMP_KEY, type MessageJump } from "../jump-to-message";
import Message from "./Message.svelte";

function renderQuoting(jump?: MessageJump) {
	return render(Message, {
		props: {
			message: apiResponseMessageSchema.parse({
				messageId: "m1",
				conversationId: "100001:100002",
				senderId: 100002,
				timestamp: Date.UTC(2026, 9, 5, 9, 5),
				type: "Text",
				body: { text: "sure" },
				replyToMessage: {
					messageId: "m0",
					senderId: 100001,
					type: "Text",
					body: { text: "lunch?" },
				},
			}),
			isOut: false,
			isRead: null,
			indexInStack: 0,
			stackLength: 1,
		},
		context: jump ? new Map([[MESSAGE_JUMP_KEY, jump]]) : undefined,
	});
}

beforeEach(() => {
	runningOn("ios");
});

afterEach(() => {
	resetPlatform();
	cleanup();
	vi.clearAllMocks();
});

describe("quoted message navigation", () => {
	it("tags each message row with its id so a jump can find it", () => {
		const { container } = renderQuoting();
		expect(
			container.querySelector(
				'[data-slot="message"][data-message-id="m1"]',
			),
		).not.toBeNull();
	});

	it("offers the quote as a button that jumps to the quoted message", async () => {
		const jump = vi.fn<MessageJump>(() => Promise.resolve(true));
		renderQuoting(jump);

		const button = screen.getByRole("button", {
			name: "Go to quoted message: lunch?",
		});
		button.click();
		await tick();

		expect(jump).toHaveBeenCalledWith("m0");
		expect(toastMock.error).not.toHaveBeenCalled();
	});

	it("says so when the quoted message cannot be found", async () => {
		const jump = vi.fn<MessageJump>(() => Promise.resolve(false));
		renderQuoting(jump);

		screen.getByRole("button", { name: /Go to quoted message/ }).click();
		await vi.waitFor(() =>
			expect(toastMock.error).toHaveBeenCalledWith(
				"Couldn’t find the quoted message",
			),
		);
	});

	it("keeps a plain label where there is nowhere to jump", () => {
		renderQuoting();
		expect(
			screen.queryByRole("button", { name: /Go to quoted message/ }),
		).toBeNull();
		expect(screen.getByText("lunch?")).toBeTruthy();
	});
});
