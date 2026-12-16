import { describe, expect, it } from "vitest";

import { isTagKeyOffered } from "#lib/model/users/tags.ts";

describe("isTagKeyOffered", () => {
	it("withholds the FTM and MTF tags while the gender filter flag is on", () => {
		const isOffered = (key: string) =>
			isTagKeyOffered({ key, genderFilterFlag: true });
		expect(isOffered("ftm")).toBe(false);
		expect(isOffered("mtf")).toBe(false);
		expect(isOffered("coffee")).toBe(true);
	});

	it("offers the FTM and MTF tags while the gender filter flag is off", () => {
		expect(isTagKeyOffered({ key: "ftm", genderFilterFlag: false })).toBe(
			true,
		);
		expect(isTagKeyOffered({ key: "mtf", genderFilterFlag: false })).toBe(
			true,
		);
	});
});

describe("readableTagKey", () => {
	it.each([
		["pits", "Pits"],
		["safer_sex", "Safer sex"],
		["open-relationship", "Open relationship"],
		["ftm", "FTM"],
		["  ", "  "],
	])("turns %j into %j", async (key, expected) => {
		const { readableTagKey } = await import("#lib/model/users/tags.ts");
		expect(readableTagKey(key)).toBe(expected);
	});

	it("prefers Grindr’s own text when it has one", async () => {
		const { tagLabel } = await import("#lib/model/users/tags.ts");
		expect(tagLabel(new Map([["pits", "aisselles"]]), "pits")).toBe(
			"aisselles",
		);
	});
});
