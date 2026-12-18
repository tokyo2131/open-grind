import { expect, it } from "vitest";

import { DEFAULT_APPEARANCE, storeTheme } from "./appearance";
import {
	displayBackupPatch,
	exportDisplayBackup,
	parseDisplayBackup,
} from "./display-backup";

const theme = {
	id: "device-id",
	name: "local theme",
	background: "#124456",
	accent: "#ffff00",
	glass: "#eeeeee",
};
const initial = {
	appearance: {
		...storeTheme(DEFAULT_APPEARANCE, theme),
		nativeGlass: false,
	},
	appearanceMode: "system" as const,
	units: "imperial" as const,
	systemUnitsPending: true,
	hapticFeedback: false,
};
const input = {
	format: "nightgilt-display-settings",
	version: 1,
	mode: "light",
	units: "metric",
	palette: { preset: "tide" },
};

it("exports only display settings, no local IDs, names or special device settings", () => {
	const source = { ...initial, geohash: "private", revealProfileViews: true };
	expect(JSON.parse(exportDisplayBackup(source))).toEqual({
		format: "nightgilt-display-settings",
		version: 2,
		hapticFeedback: false,
		mode: "system",
		units: "imperial",
		palette: {
			preset: "custom",
			accent: theme.accent,
			background: theme.background,
			glass: theme.glass,
		},
	});
});

it.each([
	{ ...input, version: 2 },
	{ ...input, mode: "default" },
	{ ...input, units: null },
	{ ...input, notificationsEnabled: true },
	{ ...input, palette: { ...input.palette, nativeGlass: true } },
	{
		...input,
		palette: {
			preset: "custom",
			accent: "var(--anything)",
			background: "#abcd",
			glass: "xxx",
		},
	},
])("rejects a backup outside the versioned allowlist: %j", (data) => {
	expect(() => parseDisplayBackup(JSON.stringify(data))).toThrow();
});
it("rejects oversized or malformed data", () => {
	expect(() =>
		parseDisplayBackup(" ".repeat(2000) + JSON.stringify(input)),
	).toThrow(RangeError);
	expect(() => parseDisplayBackup("{")).toThrow();
});
it("restores only display choices, without removing saved presets or changing native glass", () => {
	const restored = displayBackupPatch(
		initial,
		parseDisplayBackup(JSON.stringify(input)),
	);
	expect(restored).toEqual({
		appearance: {
			...initial.appearance,
			preset: "tide",
			activeThemeId: null,
			accent: "#7dd3fc",
			background: "#071018",
			glass: "#e6f6ff",
		},
		appearanceMode: "light",
		units: "metric",
		systemUnitsPending: false,
	});
});
it("keeps the existing preset link if the backed-up palette is already selected", () => {
	const restored = displayBackupPatch(
		initial,
		parseDisplayBackup(exportDisplayBackup(initial)),
	);
	expect(restored.appearance).toBe(initial.appearance);
});

it("restores explicit haptics from a v2 portable backup", () => {
	const incoming = parseDisplayBackup(
		JSON.stringify({ ...input, version: 2, hapticFeedback: true }),
	);
	expect(displayBackupPatch(initial, incoming)).toMatchObject({
		hapticFeedback: true,
	});
});

it("never changes haptics when importing a legacy backup", () => {
	const incoming = parseDisplayBackup(JSON.stringify(input));
	expect(displayBackupPatch(initial, incoming)).not.toHaveProperty(
		"hapticFeedback",
	);
});

it("rejects private fields in new backups too", () => {
	expect(() =>
		parseDisplayBackup(
			JSON.stringify({
				...input,
				version: 2,
				hapticFeedback: true,
				quietHours: { enabled: true },
			}),
		),
	).toThrow();
});
