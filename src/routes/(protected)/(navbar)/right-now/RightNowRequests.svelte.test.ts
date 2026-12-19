// @vitest-environment jsdom

import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
	getReceivedRightNowRequests: vi.fn(),
	updateRightNowRequest: vi.fn(),
}));

vi.mock("#lib/api/right-now/requests.ts", () => api);
vi.mock("#lib/util/breakpoints.svelte.ts", () => ({
	above: () => ({ current: true }),
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import RightNowRequests from "./RightNowRequests.svelte";

const row = {
	id: 3,
	profileId: 7,
	displayName: "Synthetic sender",
	status: "PENDING",
	postId: 18,
	createdAt: 1_800_000_000_000,
	updatedAt: 1_800_000_000_020,
};

beforeEach(() => {
	api.getReceivedRightNowRequests.mockReset().mockResolvedValue([row]);
	api.updateRightNowRequest.mockReset().mockResolvedValue(undefined);
});

afterEach(cleanup);

async function open() {
	await fireEvent.click(
		screen.getByRole("button", { name: "Right Now Requests" }),
	);
	return screen.findByRole("dialog", { name: "Right Now Requests" });
}

describe("Right Now Requests", () => {
	it("loads only on opening and shows only pending requests for the active post", async () => {
		api.getReceivedRightNowRequests.mockResolvedValue([
			row,
			row,
			{ ...row, id: 4, displayName: "Other post", postId: 19 },
			{
				...row,
				id: 5,
				displayName: "Already resolved",
				status: "ACCEPTED",
			},
		]);
		render(RightNowRequests, { props: { postId: 18 } });
		expect(api.getReceivedRightNowRequests).not.toHaveBeenCalled();
		const dialog = await open();
		await within(dialog).findByText(row.displayName);
		expect(within(dialog).getAllByRole("listitem")).toHaveLength(1);
		expect(within(dialog).queryByText("Other post")).toBeNull();
		expect(within(dialog).queryByText("Already resolved")).toBeNull();
	});

	it("discloses profile reveal and submits only after confirming", async () => {
		render(RightNowRequests, { props: { postId: 18 } });
		const dialog = await open();
		await fireEvent.click(
			await within(dialog).findByRole("button", {
				name: "Accept request",
			}),
		);
		expect(within(dialog).getByText(/reveals your profile/)).toBeTruthy();
		expect(api.updateRightNowRequest).not.toHaveBeenCalled();
		await fireEvent.click(
			within(dialog).getByRole("button", { name: "Accept request" }),
		);
		expect(api.updateRightNowRequest).toHaveBeenCalledExactlyOnceWith({
			requestId: 3,
			status: "ACCEPTED",
		});
		expect(
			await within(dialog).findByText("No pending requests."),
		).toBeTruthy();
	});

	it("does not show success or retry a decline when its response is lost", async () => {
		api.updateRightNowRequest.mockRejectedValue(new Error("timeout"));
		render(RightNowRequests, { props: { postId: 18 } });
		const dialog = await open();
		await fireEvent.click(
			await within(dialog).findByRole("button", {
				name: "Decline request",
			}),
		);
		await fireEvent.click(
			within(dialog).getByRole("button", { name: "Decline request" }),
		);
		expect((await within(dialog).findByRole("alert")).textContent).toMatch(
			/refresh before trying again/i,
		);
		expect(within(dialog).queryByText("Request declined.")).toBeNull();
		expect(api.updateRightNowRequest).toHaveBeenCalledTimes(1);
		expect(api.getReceivedRightNowRequests).toHaveBeenCalledTimes(1);
		await fireEvent.click(
			within(dialog).getByRole("button", { name: "Refresh requests" }),
		);
		expect(api.getReceivedRightNowRequests).toHaveBeenCalledTimes(2);
	});

	it("ignores stale rows after the owner changes", async () => {
		const delayed = Promise.withResolvers<unknown>();
		api.getReceivedRightNowRequests
			.mockReturnValueOnce(delayed.promise)
			.mockResolvedValue([]);
		const { rerender } = render(RightNowRequests, {
			props: { postId: 18 },
		});
		await open();
		clearAccountCaches();
		await rerender({ postId: 19 });
		const dialog = await open();
		delayed.resolve([row]);
		await tick();
		expect(
			await within(dialog).findByText("No pending requests."),
		).toBeTruthy();
		expect(within(dialog).queryByText(row.displayName)).toBeNull();
		expect(api.updateRightNowRequest).not.toHaveBeenCalled();
	});
});

it("opens the account-wide pending Right Now queue from Inbox", async () => {
	api.getReceivedRightNowRequests.mockResolvedValue([
		row,
		row,
		{ ...row, id: 4, postId: 19, displayName: "Other post" },
		{ ...row, id: 5, status: "DECLINED", displayName: "Resolved" },
	]);
	render(RightNowRequests, { props: { postId: null, allPosts: true } });
	expect(api.getReceivedRightNowRequests).not.toHaveBeenCalled();
	const dialog = await open();
	await within(dialog).findByText("Other post");
	expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);
	expect(within(dialog).queryByText("Resolved")).toBeNull();
});
