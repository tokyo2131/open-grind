import { describe, expect, it } from "vitest";

import { searchSettings } from "./settings-search";

describe("searchSettings", () => {
	it("finds PIN settings from a short query", () => {
		expect(searchSettings("pin").map((hit) => hit.href)).toContain(
			"/settings/app/pin",
		);
	});

	it("returns nothing for a blank query", () => {
		expect(searchSettings("  ")).toEqual([]);
	});
});
