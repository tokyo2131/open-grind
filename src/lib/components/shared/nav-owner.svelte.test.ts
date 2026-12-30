import { describe, expect, it } from "vitest";

import {
	claimNavOwnership,
	currentNavOwner,
	navOwnerClaims,
} from "./nav-owner.svelte.ts";

describe("single navigation owner", () => {
	it("gives ownership to the newest mounted dock only", () => {
		const first = claimNavOwnership();
		expect(first.owns).toBe(true);
		expect(currentNavOwner()).toBe(first.id);
		const second = claimNavOwnership();
		expect(second.owns).toBe(true);
		expect(first.owns).toBe(false);
		expect(navOwnerClaims()).toBe(2);
		second.release();
		first.release();
	});

	it("hands ownership back when the newer dock unmounts", () => {
		const first = claimNavOwnership();
		const second = claimNavOwnership();
		second.release();
		expect(first.owns).toBe(true);
		first.release();
		expect(navOwnerClaims()).toBe(0);
	});

	it("keeps the newer owner when the older dock unmounts first", () => {
		const older = claimNavOwnership();
		const newer = claimNavOwnership();
		older.release();
		expect(newer.owns).toBe(true);
		newer.release();
	});
});
