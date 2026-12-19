import { expect, it } from "vitest";

import { DEFAULT_APPEARANCE } from "#lib/theme/appearance.ts";
import {
	BACKUP_LIMIT,
	backupPatch,
	exportPortableBackup,
	parsePortableBackup,
} from "./portable-backup";
import type { Preferences } from "./preferences.svelte";

const prefs = {
	appearance: DEFAULT_APPEARANCE,
	appearanceMode: "system",
	units: "metric",
	systemUnitsPending: false,
	hapticFeedback: true,
	quickReplies: { profileId: 123, phrases: ["Hello"] },
	savedLocations: [],
	gridSearchFilters: {},
	rightNowFeedFilters: {},
	geohash: "secret",
} as unknown as Preferences;
it("exports only portable choices by default", () => {
	const data = exportPortableBackup(prefs, 123, false);
	expect(data).not.toContain("secret");
	expect(data).not.toContain("Hello");
	expect(parsePortableBackup(data, 123)).toMatchObject({
		owner: 123,
		haptics: true,
	});
});
it("requires explicit personal export and restricts it to the owning account", () => {
	const data = exportPortableBackup(prefs, 123, true);
	expect(parsePortableBackup(data, 123).phrases).toEqual(["Hello"]);
	expect(() => parsePortableBackup(data, 124)).toThrow();
	const other = parsePortableBackup(
		exportPortableBackup(prefs, 124, true),
		124,
	);
	expect(other.phrases).toEqual([]);
});
it("rejects unknown settings, invalid versions, and oversized backups", () => {
	const data = parsePortableBackup(
		exportPortableBackup(prefs, 123, false),
		123,
	);
	expect(() =>
		parsePortableBackup(JSON.stringify({ ...data, version: 2 }), 123),
	).toThrow();
	expect(() =>
		parsePortableBackup(
			JSON.stringify({ ...data, geohash: "secret" }),
			123,
		),
	).toThrow();
	expect(() =>
		parsePortableBackup(" ".repeat(BACKUP_LIMIT + 1), 123),
	).toThrow(RangeError);
});
it("restores allowed choices without touching location, privacy or credentials", () => {
	const patch = backupPatch(
		prefs,
		parsePortableBackup(exportPortableBackup(prefs, 123, false), 123),
	);
	expect(patch).toMatchObject({ hapticFeedback: true, units: "metric" });
	for (const forbidden of [
		"geohash",
		"quickReplies",
		"revealProfileViews",
		"password",
		"pin",
		"savedLocations",
	])
		expect(patch).not.toHaveProperty(forbidden);
});
