// @vitest-environment jsdom

import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { send, outbox } = vi.hoisted(() => ({ send: vi.fn(), outbox: vi.fn() }));
vi.mock("#lib/api/right-now/requests.ts", () => ({
	sendRightNowRequest: send,
	getSentRightNowRequests: outbox,
}));
vi.mock("#lib/util/breakpoints.svelte.ts", () => ({
	above: () => ({ current: true }),
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import RightNowSendRequest from "./RightNowSendRequest.svelte";

beforeEach(() => {
	send.mockReset().mockResolvedValue(undefined);
	outbox.mockReset().mockResolvedValue([]);
});
afterEach(cleanup);

const props = () => ({ postId: 23, expiresAt: Date.now() + 300_000 });

async function open() {
	await fireEvent.click(screen.getByRole("button", { name: "Ask to chat" }));
	return screen.findByRole("dialog", { name: "Ask to chat" });
}

describe("Right Now send request", () => {
	it("does not send before explicit confirmation, and sends the post id once", async () => {
		render(RightNowSendRequest, { props: props() });
		const dialog = await open();
		expect(within(dialog).getByText(/see your profile/)).toBeTruthy();
		expect(send).not.toHaveBeenCalled();
		const confirm = await within(dialog).findByRole("button", {
			name: "Send request",
		});
		await fireEvent.click(confirm);
		await fireEvent.click(confirm);
		expect(send).toHaveBeenCalledExactlyOnceWith(23);
		expect(await within(dialog).findByText("Request sent.")).toBeTruthy();
	});

	it("does not send when an outstanding request for that post already exists", async () => {
		outbox.mockResolvedValueOnce([{ postId: 23, status: "PENDING" }]);
		render(RightNowSendRequest, { props: props() });
		const dialog = await open();
		expect(
			await within(dialog).findByText("Waiting for a reply."),
		).toBeTruthy();
		expect(
			within(dialog).queryByRole("button", { name: "Send request" }),
		).toBeNull();
		expect(send).not.toHaveBeenCalled();
	});

	it("cannot submit a prior draft after switching accounts", async () => {
		render(RightNowSendRequest, { props: props() });
		const dialog = await open();
		const old = await within(dialog).findByRole("button", {
			name: "Send request",
		});
		clearAccountCaches();
		await fireEvent.click(old);
		expect(send).not.toHaveBeenCalled();
	});

	it("cannot dispatch a request after the post expires during confirmation", async () => {
		const { rerender } = render(RightNowSendRequest, { props: props() });
		const dialog = await open();
		const confirm = await within(dialog).findByRole("button", {
			name: "Send request",
		});
		await rerender({ expiresAt: Date.now() - 1 });
		await fireEvent.click(confirm);
		expect(send).not.toHaveBeenCalled();
	});
});
