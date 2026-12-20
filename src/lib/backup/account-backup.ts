import z from "zod";

import { getSavedPhrases } from "#lib/api/messaging/phrases.ts";
import {
	getPreferences,
	type Preferences,
	setPreferences,
} from "#lib/app-data/preferences.svelte.ts";
import { readAutomation, writeAutomation } from "#lib/automation/rules.ts";
import { savedLocationsSchema } from "#lib/location/saved-locations.ts";
import {
	readSexualHealth,
	writeSexualHealth,
} from "#lib/sexual-health/store.ts";
import { appearanceModeSchema } from "#lib/theme/appearance-mode.ts";
import { appearanceSchema } from "#lib/theme/appearance.ts";
import { unitSystemSchema } from "#lib/util/units.ts";
import { readZip, writeZip, zipText } from "./zip.ts";

const encoder = new TextEncoder();

export const BACKUP_CATEGORIES = [
	"settings",
	"saved_locations",
	"saved_phrases",
	"sexual_health",
	"automation",
] as const;

export type BackupCategory = (typeof BACKUP_CATEGORIES)[number];

const manifestSchema = z.object({
	format: z.literal("nightgilt-backup-v1"),
	exportedAt: z.number(),
	categories: z.array(z.enum(BACKUP_CATEGORIES)),
});

export async function exportAccountBackup(
	categories: readonly BackupCategory[] = BACKUP_CATEGORIES,
): Promise<Uint8Array> {
	const preferences = await getPreferences();
	const entries = [
		{
			name: "manifest.json",
			data: encoder.encode(
				JSON.stringify({
					format: "nightgilt-backup-v1",
					exportedAt: Date.now(),
					categories,
				}),
			),
		},
	];
	if (categories.includes("settings")) {
		entries.push({
			name: "settings.json",
			data: encoder.encode(
				JSON.stringify({
					appearance: preferences.appearance,
					appearanceMode: preferences.appearanceMode,
					units: preferences.units,
					hapticFeedback: preferences.hapticFeedback,
					blurPhotos: preferences.blurPhotos,
				}),
			),
		});
	}
	if (categories.includes("saved_locations")) {
		entries.push({
			name: "saved-locations.json",
			data: encoder.encode(JSON.stringify(preferences.savedLocations)),
		});
	}
	if (categories.includes("saved_phrases")) {
		const phrases = await getSavedPhrases().catch(() => []);
		entries.push({
			name: "saved-phrases.json",
			data: encoder.encode(JSON.stringify(phrases)),
		});
	}
	if (categories.includes("sexual_health")) {
		entries.push({
			name: "sexual-health.json",
			data: encoder.encode(JSON.stringify(readSexualHealth())),
		});
	}
	if (categories.includes("automation")) {
		entries.push({
			name: "automation.json",
			data: encoder.encode(JSON.stringify(readAutomation())),
		});
	}
	return writeZip(entries);
}

export async function importAccountBackup(bytes: Uint8Array): Promise<number> {
	const entries = readZip(bytes);
	const manifest = manifestSchema.parse(
		JSON.parse(zipText(entries, "manifest.json") ?? "null"),
	);
	let restored = 0;
	if (manifest.categories.includes("settings")) {
		const settings = JSON.parse(
			zipText(entries, "settings.json") ?? "{}",
		) as Record<string, unknown>;
		const next: Partial<Preferences> = {};
		if (settings.appearance !== undefined)
			next.appearance = appearanceSchema.parse(settings.appearance);
		if (settings.appearanceMode !== undefined)
			next.appearanceMode = appearanceModeSchema.parse(
				settings.appearanceMode,
			);
		if (settings.units !== undefined)
			next.units = unitSystemSchema.parse(settings.units);
		if (typeof settings.hapticFeedback === "boolean")
			next.hapticFeedback = settings.hapticFeedback;
		if (typeof settings.blurPhotos === "boolean")
			next.blurPhotos = settings.blurPhotos;
		await setPreferences(next);
		restored += 1;
	}
	if (manifest.categories.includes("saved_locations")) {
		await setPreferences({
			savedLocations: savedLocationsSchema.parse(
				JSON.parse(zipText(entries, "saved-locations.json") ?? "[]"),
			),
		});
		restored += 1;
	}
	if (manifest.categories.includes("sexual_health")) {
		writeSexualHealth(
			JSON.parse(zipText(entries, "sexual-health.json") ?? "{}"),
		);
		restored += 1;
	}
	if (manifest.categories.includes("automation")) {
		writeAutomation(
			JSON.parse(zipText(entries, "automation.json") ?? "{}"),
		);
		restored += 1;
	}
	return restored;
}
