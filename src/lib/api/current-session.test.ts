import { beforeEach, describe, expect, it, vi } from "vitest";

const { current } = vi.hoisted(() => ({
	current: vi.fn<() => Promise<{ profileId: number | null }>>(),
}));
vi.mock("#lib/api/methods.ts", () => ({ callMethod: current }));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import {
	forgetSignedInProfileId,
	signedInProfileId,
	signedInProfileIdSnapshot,
} from "./current-session";

beforeEach(() => {
	forgetSignedInProfileId();
	current.mockReset();
});

describe("signed-in profile snapshot", () => {
	it("does not repopulate an explicitly forgotten profile from a pending read", async () => {
		const pending = Promise.withResolvers<{ profileId: number }>();
		current.mockReturnValueOnce(pending.promise);

		const old = signedInProfileId();
		forgetSignedInProfileId();
		pending.resolve({ profileId: 31 });

		await old;
		expect(signedInProfileIdSnapshot()).toBeNull();
		await expect(old).resolves.toBeNull();
	});

	it("clears the snapshot on account reset and discards older pending results", async () => {
		current.mockResolvedValueOnce({ profileId: 31 });
		await expect(signedInProfileId()).resolves.toBe(31);
		const pending = Promise.withResolvers<{ profileId: number }>();
		current.mockReturnValueOnce(pending.promise);

		const old = signedInProfileId();
		clearAccountCaches();
		const immediatelyAfterReset = signedInProfileIdSnapshot();
		current.mockResolvedValueOnce({ profileId: 42 });
		await expect(signedInProfileId()).resolves.toBe(42);
		pending.resolve({ profileId: 31 });
		await old;

		expect(signedInProfileIdSnapshot()).toBe(42);
		expect(immediatelyAfterReset).toBeNull();
		await expect(old).resolves.toBeNull();
	});
});
