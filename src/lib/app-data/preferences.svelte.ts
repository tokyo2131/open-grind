import { decode, encode } from "@msgpack/msgpack";
import { toast } from "svelte-sonner";
import z from "zod";

import { backdropBlurCalibrationSchema } from "#lib/blur/calibration/decide.ts";
import { backdropBlurQualitySchema } from "#lib/blur/quality.ts";
import { getRegionalSettings, t } from "#lib/i18n/index.ts";
import { gridSearchFiltersSchema } from "#lib/model/browse/grid/filters.ts";
import { coarsenGeohash, geohashSchema } from "#lib/model/geohash.ts";
import { savedLocationsSchema } from "#lib/location/saved-locations.ts";
import { rightNowFeedFiltersSchema } from "#lib/model/right-now/filters.ts";
import {
	languageSyncSchema,
	languageTagSchema,
} from "#lib/platform/language-sync.ts";
import {
	regionalSettingsArrived,
	regionalSettingsArrivedInTime,
} from "#lib/platform/regional-settings.ts";
import { appearanceSchema } from "#lib/theme/appearance.ts";
import { unitSystemFor, unitSystemSchema } from "#lib/util/units.ts";
import { existsAppDataFile, readAppDataFile, writeAppDataFileAtomic } from ".";

const preferencesSchema = z.object({
	appearance: appearanceSchema,
	autoUpdateLocation: z.boolean().default(false),
	backdropBlurCalibration: backdropBlurCalibrationSchema
		.nullable()
		.default(null)
		.catch(null),
	backdropBlurQuality: backdropBlurQualitySchema
		.nullable()
		.default(null)
		.catch(null),
	geohash: geohashSchema.nullable().default(null),
	giphyConsent: z.boolean().default(false),
	hapticFeedback: z.boolean().default(true),
	language: languageTagSchema.nullable().default(null).catch(null),
	languageSync: languageSyncSchema.nullable().default(null).catch(null),
	onboardingComplete: z.boolean().default(false),
	gridSearchFilters: gridSearchFiltersSchema.optional(),
	notificationsEnabled: z.boolean().default(false),
	revealMessageRead: z.boolean().default(false),
	revealProfileViews: z.boolean().default(false),
	rightNowFeedFilters: rightNowFeedFiltersSchema.optional(),
	savedLocations: savedLocationsSchema,
	showMatureContent: z.boolean().default(false),
	stayOnline: z.boolean().default(true),
	incognitoMode: z.boolean().default(false),
	systemUnitsPending: z.boolean().default(false),
	units: unitSystemSchema.default("metric"),
});

export type Preferences = z.infer<typeof preferencesSchema>;

export type BooleanPreference = {
	[Key in keyof Preferences]-?: Preferences[Key] extends boolean
		? Key
		: never;
}[keyof Preferences];

let writeQueue: Promise<unknown> = Promise.resolve();
let snapshot = $state<Preferences>(preferencesSchema.parse({}));
let loaded = $state(false);

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
	const run = writeQueue.then(task);
	writeQueue = run.then(
		() => undefined,
		() => undefined,
	);
	return run;
}

let cache: Preferences | null = null;
let hydrating: Promise<Preferences> | null = null;

// A precision-12 geohash is a few centimeters. The location APIs already
// send the ~110 m cell from `coarsenGeohash`. Persist that cell so
// preferences.data does not keep a finer fix than the app shares.
function coarsePreferences(preferences: Preferences): Preferences {
	if (preferences.geohash === null) return preferences;
	const geohash = coarsenGeohash(preferences.geohash);
	if (geohash === preferences.geohash) return preferences;
	return { ...preferences, geohash };
}

function publish(preferences: Preferences): void {
	const stored = coarsePreferences(preferences);
	cache = stored;
	snapshot = stored;
	loaded = true;
}

function adoptSystemUnitsOnArrival(): void {
	void regionalSettingsArrived()
		.then(() =>
			enqueueWrite(async () => {
				const current = await getPreferences();
				if (!current.systemUnitsPending) return;
				const preferences = preferencesSchema.parse({
					...current,
					units: unitSystemFor(
						getRegionalSettings().measurementSystem,
					),
					systemUnitsPending: false,
				});
				await writePreferences(preferences);
				publish(preferences);
			}),
		)
		.catch(console.error);
}

async function withSystemUnits(
	preferences: Partial<Preferences>,
): Promise<Preferences> {
	const arrived = await regionalSettingsArrivedInTime();
	if (!arrived) adoptSystemUnitsOnArrival();
	const measurementSystem = arrived
		? getRegionalSettings().measurementSystem
		: undefined;
	return preferencesSchema.parse({
		...preferences,
		units: unitSystemFor(measurementSystem),
		systemUnitsPending: !arrived,
	});
}

async function writePreferences(incoming: Preferences): Promise<void> {
	const preferences = coarsePreferences(incoming);
	await writeAppDataFileAtomic({
		path: "preferences.data",
		content: encode(preferences),
	});
}

async function readStoredPreferences(): Promise<Preferences | undefined> {
	if (!(await existsAppDataFile("preferences.data"))) return undefined;
	const bytes = await readAppDataFile("preferences.data");
	return preferencesSchema.parse(decode(bytes));
}

async function readFromDisk(): Promise<Preferences> {
	const stored = await readStoredPreferences();
	const snapped =
		stored === undefined ? undefined : coarsePreferences(stored);
	const geohashChanged =
		stored !== undefined &&
		snapped !== undefined &&
		snapped.geohash !== stored.geohash;
	if (snapped !== undefined && !snapped.systemUnitsPending) {
		if (geohashChanged)
			await writePreferences(snapped).catch(console.error);
		return snapped;
	}
	const preferences = coarsePreferences(await withSystemUnits(snapped ?? {}));
	if (!preferences.systemUnitsPending)
		await writePreferences(preferences).catch(console.error);
	return preferences;
}

export async function getPreferences(): Promise<Preferences> {
	if (cache !== null) return structuredClone(cache);
	hydrating ??= readFromDisk()
		.then((preferences) => {
			publish(preferences);
			return preferences;
		})
		.catch((error: unknown) => {
			console.error(error);
			toast.error(t("settings.preferences.errors.loadFailed"), {
				action: {
					label: t("settings.preferences.reset"),
					onClick: () => void resetToDefaults(),
				},
				duration: 10000,
				id: "load-preferences-error",
			});
			throw error;
		})
		.finally(() => {
			hydrating = null;
		});
	return structuredClone(await hydrating);
}

export function preferencesSnapshot(): Preferences {
	return snapshot;
}

export function preferencesLoaded(): boolean {
	return loaded;
}

export async function hydratePreferences(): Promise<void> {
	await getPreferences();
}

export async function setPreferences(
	newValues: Partial<Preferences>,
): Promise<void> {
	await enqueueWrite(async () => {
		const oldValues = await getPreferences();
		const preferences = preferencesSchema.parse({
			...oldValues,
			...newValues,
			systemUnitsPending:
				oldValues.systemUnitsPending && newValues.units === undefined,
		});
		await writePreferences(preferences);
		publish(preferences);
	});
}

// Read-modify-write inside the write queue, so two quick edits to a list
// preference (saved locations) never drop one another.
export async function updatePreferences(
	update: (current: Preferences) => Partial<Preferences>,
): Promise<void> {
	await enqueueWrite(async () => {
		const oldValues = await getPreferences();
		const preferences = preferencesSchema.parse({
			...oldValues,
			...update(oldValues),
		});
		await writePreferences(preferences);
		publish(preferences);
	});
}

async function resetToDefaults(): Promise<void> {
	await enqueueWrite(async () => {
		const preferences = await withSystemUnits({});
		await writePreferences(preferences);
		publish(preferences);
	});
	window.location.reload();
}

const accountPreferenceKeys = [
	"autoUpdateLocation",
	"geohash",
	"gridSearchFilters",
	"notificationsEnabled",
	"rightNowFeedFilters",
	"savedLocations",
] as const;

export async function clearAccountPreferences(): Promise<void> {
	await enqueueWrite(async () => {
		const kept: Partial<Preferences> = { ...(await getPreferences()) };
		for (const key of accountPreferenceKeys) delete kept[key];
		const preferences = preferencesSchema.parse(kept);
		publish(preferences);
		await writePreferences(preferences);
	});
}
