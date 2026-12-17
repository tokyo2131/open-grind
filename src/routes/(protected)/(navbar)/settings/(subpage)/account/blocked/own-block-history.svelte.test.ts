// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { session, fetchRest } = vi.hoisted(() => ({
	session: { profileId: 10 },
	fetchRest: vi.fn(),
}));

vi.mock("#lib/api/current-session.ts", () => ({
	signedInProfileIdSnapshot: () => session.profileId,
}));
vi.mock("#lib/api/transport.ts", async (original) => ({
	...(await original<typeof import("#lib/api/transport.ts")>()),
	fetchRest,
}));
vi.mock("$app/navigation", () => ({
	beforeNavigate: vi.fn(),
	afterNavigate: vi.fn(),
}));
vi.mock("$app/state", () => ({
	page: { url: { pathname: "/settings/account/blocked" } },
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import {
	clearStoredBlockHistory,
	readOwnBlockHistory,
} from "#lib/api/browse/block-history.ts";
import { blockUser, unblockUser } from "#lib/api/browse/blocks.ts";
import { pendingRequest } from "#lib/test/pending-request.ts";
import { resetNowForTesting, setNowForTesting } from "#lib/util/clock.ts";
import BlockedUsersPage from "./+page.svelte";

function acknowledged() {
	fetchRest.mockResolvedValueOnce({ assertOk() {} });
}

function blocking(...profileIds: number[]) {
	fetchRest.mockResolvedValueOnce({
		jsonParsed: () => ({
			blocking: profileIds.map((profileId) => ({
				profileId,
				blockedTime: 0,
			})),
		}),
	});
}

beforeEach(() => {
	session.profileId = 10;
	fetchRest.mockReset();
	clearAccountCaches();
	clearStoredBlockHistory();
});
afterEach(() => {
	cleanup();
	resetNowForTesting();
});

it("records only successful own block and unblock actions with device timestamps", async () => {
	setNowForTesting(() => 1000);
	acknowledged();
	blocking(20);
	await blockUser({ profileId: 20 });
	setNowForTesting(() => 2000);
	acknowledged();
	await unblockUser({ profileId: 20 });

	expect(readOwnBlockHistory(10)).toEqual([
		{ profileId: 20, action: "unblock", at: 2000 },
		{ profileId: 20, action: "block", at: 1000 },
	]);
});

it("records neither an unconfirmed block nor a failed unblock", async () => {
	acknowledged();
	blocking();
	await expect(blockUser({ profileId: 20 })).rejects.toThrow("does not list");
	const request = pendingRequest(fetchRest);
	const unblock = unblockUser({ profileId: 20 });
	request.fail();
	await expect(unblock).rejects.toThrow("status 500");
	expect(readOwnBlockHistory(10)).toEqual([]);
});

it("keeps account records separate and drops a confirmation crossing a session change", async () => {
	acknowledged();
	blocking(20);
	await blockUser({ profileId: 20 });
	const request = pendingRequest(fetchRest);
	const outstanding = unblockUser({ profileId: 20 });
	session.profileId = 11;
	clearAccountCaches();
	request.succeed();
	await outstanding;

	expect(readOwnBlockHistory(10)).toEqual([]);
	expect(readOwnBlockHistory(11)).toEqual([]);
	session.profileId = 10;
	expect(readOwnBlockHistory(10).map(({ action }) => action)).toEqual([
		"block",
	]);
	clearStoredBlockHistory();
	expect(readOwnBlockHistory(10)).toEqual([]);
});

it("exposes local history and timestamps from the existing Blocked Users settings page", async () => {
	setNowForTesting(() => 1000);
	acknowledged();
	blocking(20);
	await blockUser({ profileId: 20 });

	render(BlockedUsersPage, {
		props: { data: { ourProfileId: 10 }, params: {} },
	});
	const summary = screen.getByText("Your block history");
	const details = summary.closest("details");
	expect(details).not.toBeNull();
	summary.click();
	expect(details?.open).toBe(true);
	expect(details?.contains(screen.getByText("Blocked profile 20"))).toBe(
		true,
	);
	expect(details?.querySelector("time")?.dateTime).toBe(
		"1970-01-01T00:00:01.000Z",
	);
	expect(
		screen.getByText(
			/does not show actions from before this feature, other devices, or who blocked you/,
		),
	).not.toBeNull();
});

it("does not turn a successful block into an error when browser storage is unavailable", async () => {
	const setItem = vi
		.spyOn(Storage.prototype, "setItem")
		.mockImplementationOnce(() => {
			throw new DOMException("storage unavailable");
		});
	acknowledged();
	blocking(20);
	try {
		await expect(blockUser({ profileId: 20 })).resolves.toBeUndefined();
		expect(readOwnBlockHistory(10)).toEqual([]);
	} finally {
		setItem.mockRestore();
	}
});

it("puts the history after the list so it cannot consume its leading viewport", () => {
	blocking(20);
	const { container } = render(BlockedUsersPage, {
		props: { data: { ourProfileId: 10 }, params: {} },
	});
	const grid = container.querySelector('[data-slot="profile-list-rows"]');
	const history = screen.getByText("Your block history").closest("details");
	if (!grid || !history) throw new Error("missing blocked grid or history");
	expect(grid.compareDocumentPosition(history)).toBe(
		Node.DOCUMENT_POSITION_FOLLOWING,
	);
});

it("restarts the history disclosure closed on account change without exposing the previous entries", async () => {
	acknowledged();
	blocking(20);
	await blockUser({ profileId: 20 });

	const { rerender } = render(BlockedUsersPage, {
		props: { data: { ourProfileId: 10 }, params: {} },
	});
	const firstSummary = screen.getByText("Your block history");
	firstSummary.click();
	expect(firstSummary.closest("details")?.open).toBe(true);
	expect(screen.getByText("Blocked profile 20")).toBeTruthy();

	session.profileId = 11;
	await rerender({ data: { ourProfileId: 11 } });

	const nextSummary = screen.getByText("Your block history");
	expect(nextSummary).not.toBe(firstSummary);
	expect(nextSummary.closest("details")?.open).toBe(false);
	expect(screen.queryByText("Blocked profile 20")).toBeNull();
});
