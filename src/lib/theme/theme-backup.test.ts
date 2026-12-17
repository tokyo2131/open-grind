import { expect, it } from "vitest";

import { DEFAULT_APPEARANCE, storeTheme } from "./appearance";
import {
	exportThemeBackup,
	mergeThemeBackup,
	parseThemeBackup,
} from "./theme-backup";

const sample = {
	name: "Midnight",
	accent: "#aabbcc",
	background: "#000000",
	glass: "#ffffff",
};
const current = storeTheme(DEFAULT_APPEARANCE, { id: "old", ...sample });

it("exports only portable names and colors", () => {
	const text = exportThemeBackup(current.savedThemes);
	expect(JSON.parse(text)).toEqual({
		format: "nightgilt-theme-presets",
		version: 1,
		themes: [sample],
	});
	expect(parseThemeBackup(text)).toEqual([sample]);
});

it("rejects unspecified keys, invalid colors and overlong input", () => {
	const pack = (theme: object) =>
		JSON.stringify({
			format: "nightgilt-theme-presets",
			version: 1,
			themes: [theme],
		});
	expect(() =>
		parseThemeBackup(pack({ ...sample, location: "private" })),
	).toThrow();
	expect(() =>
		parseThemeBackup(pack({ ...sample, accent: "red" })),
	).toThrow();
	expect(() => parseThemeBackup(" ".repeat(20_000))).toThrow();
});

it("adds new values without selecting them or duplicating matching presets", () => {
	expect(
		mergeThemeBackup(
			current.savedThemes,
			[sample, { ...sample, name: "Day" }],
			() => "new",
		),
	).toEqual([...current.savedThemes, { ...sample, id: "new", name: "Day" }]);
});

it("refuses an over-capacity merge instead of discarding any saved or imported entry", () => {
	const full = Array.from({ length: 24 }, (_, i) => ({
		...sample,
		name: String(i),
		id: String(i),
	}));
	expect(() => mergeThemeBackup(full, [sample], () => "new")).toThrow();
});
