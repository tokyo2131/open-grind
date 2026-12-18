import { describe, expect, it } from "vitest";

import {
	normalizeQuickReplies,
	phrasesForOwner,
	quickRepliesSchema,
} from "./quick-replies";

describe("account-scoped quick replies", () => {
	it("trims blanks and removes duplicates", () => {
		expect(normalizeQuickReplies([" Hello ", "", "Hello", "Bye"])).toEqual([
			"Hello",
			"Bye",
		]);
	});
	it("rejects oversized input rather than silently discarding phrases", () => {
		expect(() => normalizeQuickReplies(["a".repeat(501)])).toThrow();
		expect(() =>
			normalizeQuickReplies(
				Array.from({ length: 101 }, (_, i) => String(i)),
			),
		).toThrow();
	});
	it("disallows reading another account's phrases", () => {
		const value = quickRepliesSchema.parse({
			profileId: 101,
			phrases: ["Hello"],
		});
		expect(phrasesForOwner(value, 102)).toEqual([]);
		expect(phrasesForOwner(value, 101)).toEqual(["Hello"]);
	});
	it("rejects malformed owners and invalid storage", () => {
		expect(
			quickRepliesSchema.parse({ profileId: -1, phrases: ["Hello"] }),
		).toBeNull();
		expect(quickRepliesSchema.parse(undefined)).toBeNull();
	});
});
