import z from "zod";

import {
	SAVED_LOCATION_LIMIT,
	savedLocationSchema,
} from "#lib/location/saved-locations.ts";
import { gridSearchFiltersSchema } from "#lib/model/browse/grid/filters.ts";
import { coarsenGeohash } from "#lib/model/geohash.ts";
import {
	normalizeQuickReplies,
	phrasesForOwner,
	QUICK_REPLY_LIMIT,
	quickReplySchema,
} from "#lib/model/messaging/quick-replies.ts";
import {
	replyRulesListSchema,
	rulesForOwner,
} from "#lib/model/messaging/reply-rules.ts";
import { rightNowFeedFiltersSchema } from "#lib/model/right-now/filters.ts";
import { SAVED_THEME_LIMIT, savedThemeSchema } from "#lib/theme/appearance.ts";
import {
	displayBackupPatch,
	exportDisplayBackup,
	parseDisplayBackup,
} from "#lib/theme/display-backup.ts";
import type { Preferences } from "./preferences.svelte";

export const BACKUP_LIMIT = 256_000;
const schema = z.strictObject({
	format: z.literal("nightgilt-portable-backup"),
	version: z.literal(1),
	owner: z.int().positive(),
	display: z.string().max(1024),
	themes: z.array(savedThemeSchema.strict()).max(SAVED_THEME_LIMIT),
	haptics: z.boolean(),
	phrases: z.array(quickReplySchema).max(QUICK_REPLY_LIMIT).optional(),
	rules: replyRulesListSchema.optional(),
	savedPlaces: z
		.array(
			savedLocationSchema
				.strict()
				.extend({ id: z.string().min(1).max(80) }),
		)
		.max(SAVED_LOCATION_LIMIT)
		.optional(),
	grid: gridSearchFiltersSchema.optional(),
	rightNow: rightNowFeedFiltersSchema.optional(),
});

export type PortableBackup = z.infer<typeof schema>;
export function exportPortableBackup(
	prefs: Preferences,
	owner: number,
	includePersonal: boolean,
): string {
	const value = schema.parse({
		format: "nightgilt-portable-backup",
		version: 1,
		owner,
		display: exportDisplayBackup(prefs),
		themes: prefs.appearance.savedThemes,
		haptics: prefs.hapticFeedback,
		...(includePersonal
			? {
					phrases: phrasesForOwner(prefs.quickReplies, owner),
					rules: rulesForOwner(prefs.replyRules, owner),
					savedPlaces: prefs.savedLocations.map((place) => ({
						...place,
						geohash: coarsenGeohash(place.geohash),
					})),
					grid: prefs.gridSearchFilters,
					rightNow: prefs.rightNowFeedFilters,
				}
			: {}),
	});
	const text = JSON.stringify(value, null, 2);
	if (new TextEncoder().encode(text).length > BACKUP_LIMIT)
		throw new RangeError("Backup too large");
	return text;
}

export function parsePortableBackup(
	text: string,
	owner: number,
): PortableBackup {
	if (new TextEncoder().encode(text).length > BACKUP_LIMIT)
		throw new RangeError("Backup too large");
	const value = schema.parse(JSON.parse(text));
	if (value.owner !== owner) throw new Error("Different account");
	parseDisplayBackup(value.display);
	for (const values of [value.themes, value.savedPlaces ?? []]) {
		if (new Set(values.map((entry) => entry.id)).size !== values.length)
			throw new Error("Duplicate ID");
	}
	return value;
}

export function backupPatch(
	current: Preferences,
	incoming: PortableBackup,
): Partial<Preferences> {
	const display = displayBackupPatch(
		current,
		parseDisplayBackup(incoming.display),
	);
	return {
		...display,
		appearance: {
			...display.appearance,
			savedThemes: incoming.themes,
			activeThemeId: null,
		},
		hapticFeedback: incoming.haptics,
		...(incoming.phrases === undefined
			? {}
			: {
					quickReplies: {
						profileId: incoming.owner,
						phrases: normalizeQuickReplies(incoming.phrases),
					},
				}),
		...(incoming.rules === undefined
			? {}
			: {
					replyRules: {
						profileId: incoming.owner,
						rules: incoming.rules,
					},
				}),
		...(incoming.savedPlaces === undefined
			? {}
			: {
					savedLocations: incoming.savedPlaces.map((place) => ({
						...place,
						geohash: coarsenGeohash(place.geohash),
					})),
				}),
		...(incoming.grid === undefined
			? {}
			: { gridSearchFilters: incoming.grid }),
		...(incoming.rightNow === undefined
			? {}
			: { rightNowFeedFilters: incoming.rightNow }),
	};
}
