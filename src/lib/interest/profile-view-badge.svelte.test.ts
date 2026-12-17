import { beforeEach, describe, expect, it, vi } from "vitest";

const { listeners, unlisten } = vi.hoisted(() => ({
	listeners: [] as ((event: {
		payload: {
			mostRecent: { profileId: number; timestamp: number } | null;
		};
	}) => void)[],
	unlisten: vi.fn(),
}));

vi.mock("#lib/ws.svelte.ts", () => ({
	viewedMeV1NewViewReceivedEventSchema: {},
	ws: {
		on: (
			_event: string,
			_schema: unknown,
			listener: (typeof listeners)[number],
		) => {
			listeners.push(listener);
			return Promise.resolve(unlisten);
		},
	},
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import { markProfileUnviewable } from "#lib/api/users/profile-viewability.ts";
import { getProfileViewBadge } from "./profile-view-badge.svelte";

function deliver(profileId: number, timestamp: number): void {
	listeners.at(-1)?.({ payload: { mostRecent: { profileId, timestamp } } });
}

beforeEach(async () => {
	clearAccountCaches();
	await Promise.resolve();
	listeners.length = 0;
	unlisten.mockClear();
});

describe("the incoming profile view dot", () => {
	it("drops views of blocked viewers and turns off after their removal", () => {
		const badge = getProfileViewBadge(21);
		markProfileUnviewable(31);
		deliver(31, 5);
		expect(badge.hasUnseen).toBe(false);
		deliver(32, 6);
		expect(badge.hasUnseen).toBe(true);
		markProfileUnviewable(32);
		expect(badge.hasUnseen).toBe(false);
	});

	it("clears after viewing and ignores replayed older notices", () => {
		const badge = getProfileViewBadge(21);
		deliver(32, 6);
		deliver(33, 9);
		expect(badge.hasUnseen).toBe(true);
		badge.markViewed();
		deliver(32, 6);
		deliver(33, 9);
		expect(badge.hasUnseen).toBe(false);
		deliver(33, 10);
		expect(badge.hasUnseen).toBe(true);
	});

	it("does not retain old notices or accept a callback after account reset", async () => {
		const oldBadge = getProfileViewBadge(21);
		const stale = listeners.at(-1);
		deliver(32, 6);
		clearAccountCaches();
		const replacement = getProfileViewBadge(22);
		stale?.({ payload: { mostRecent: { profileId: 32, timestamp: 12 } } });
		await Promise.resolve();
		await Promise.resolve();
		expect(unlisten).toHaveBeenCalledOnce();
		expect(oldBadge.hasUnseen).toBe(false);
		expect(replacement.hasUnseen).toBe(false);
		deliver(33, 13);
		expect(replacement.hasUnseen).toBe(true);
	});
});
