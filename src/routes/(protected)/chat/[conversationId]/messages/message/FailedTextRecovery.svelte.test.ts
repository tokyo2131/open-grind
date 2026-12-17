// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiResponseMessageSchema } from "#lib/model/messaging/messages.ts";
import { resetPlatform, runningOn } from "#lib/test/platform.ts";
import Message from "./Message.svelte";

function renderOutgoingText(
	status: "error" | "pending",
	edit: () => "restored",
) {
	render(Message, {
		props: {
			message: apiResponseMessageSchema.parse({
				messageId: "m1",
				conversationId: "100001:100002",
				senderId: 100001,
				timestamp: 1780000000,
				type: "Text",
				body: { text: "hello" },
			}),
			isOut: true,
			isRead: null,
			indexInStack: 0,
			stackLength: 2,
			status,
			onEditFailedText: edit,
		},
	});
}

beforeEach(() => runningOn("windows"));
afterEach(() => {
	cleanup();
	resetPlatform();
});

describe("failed text recovery", () => {
	it("shows the failure in a stack and offers a draft-only action with a duplicate warning", async () => {
		const edit = vi.fn(() => "restored" as const);
		renderOutgoingText("error", edit);

		expect(screen.getByText("Not sent")).toBeTruthy();
		screen.getByRole("button", { name: "Edit failed message" }).click();
		await tick();

		expect(edit).toHaveBeenCalledOnce();
		expect(screen.getByRole("status").textContent).toContain(
			"Nothing was sent",
		);
		expect(screen.getByRole("status").textContent).toContain(
			"can duplicate it",
		);
	});

	it("does not show the edit action on a pending message", () => {
		renderOutgoingText("pending", () => "restored");

		expect(
			screen.queryByRole("button", { name: "Edit failed message" }),
		).toBeNull();
	});
});
