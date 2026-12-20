import { describe, expect, it } from "vitest";

import { readZip, writeZip, zipText } from "./zip";

describe("account backup zip", () => {
	it("round-trips stored entries", () => {
		const encoder = new TextEncoder();
		const bytes = writeZip([
			{ name: "manifest.json", data: encoder.encode('{"ok":true}') },
			{ name: "settings.json", data: encoder.encode("{}") },
		]);
		const entries = readZip(bytes);
		expect(zipText(entries, "manifest.json")).toBe('{"ok":true}');
		expect(entries.map((entry) => entry.name)).toEqual([
			"manifest.json",
			"settings.json",
		]);
	});
});
