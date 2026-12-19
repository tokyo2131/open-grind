import { decode, encode } from "@msgpack/msgpack";
import { toast } from "svelte-sonner";
import z from "zod";

import { backdropBlurCalibrationSchema } from "#lib/blur/calibration/decide.ts";
import { backdropBlurQualitySchema } from "#lib/blur/quality.ts";
import {
	beginReadReceiptPreferenceWrite,
	readReceiptPreferencePending,
} from "#lib/chat/read-receipt-policy.ts";
import { getRegionalSettings, t } from "#lib/i18n/index.ts";
import { savedLocationsSchema } from "#lib/location/saved-locations.ts";
import { gridSearchFiltersSchema } from "#lib/model/browse/grid/filters.ts";
import { coarsenGeohash, geohashSchema } from "#lib/model/geohash.ts";
import { hiddenInboxSchema } from "#lib/model/messaging/hidden-inbox.ts";
import { quickRepliesSchema } from "#lib/model/messaging/quick-replies.ts";
import { replyRulesSchema } from "#lib/model/messaging/reply-rules.ts";
import { rightNowFeedFiltersSchema } from "#lib/model/right-now/filters.ts";
import {
	languageSyncSchema,
	languageTagSchema,
} from "#lib/platform/language-sync.ts";
import {
	regionalSettingsArrived,
	regionalSettingsArrivedInTime,
} from "#lib/platform/regional-settings.ts";
import { beginPresenceRevocation } from "#lib/presence/presence-preferences.ts";
import {
	quietHoursActive,
	quietHoursSchema,
} from "#lib/presence/quiet-hours.ts";
import { appearanceModeSchema } from "#lib/theme/appearance-mode.ts";
import { appearanceSchema } from "#lib/theme/appearance.ts";
import { unitSystemFor, unitSystemSchema } from "#lib/util/units.ts";
import { existsAppDataFile, readAppDataFile, writeAppDataFileAtomic } from ".";

const preferencesSchema = z.object({
	appearance: appearanceSchema,
	appearanceMode: appearanceModeSchema,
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
	exploreGeohash: geohashSchema
		.nullable()
		.default(null)
		.catch(null)
		.transform((value) => (value === null ? null : coarsenGeohash(value))),
	giphyConsent: z.boolean().default(false),
	hapticFeedback: z.boolean().default(true),
	hiddenInbox: hiddenInboxSchema,
	quickReplies: quickRepliesSchema,
	replyRules: replyRulesSchema,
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
	quietHours: quietHoursSchema.nullable().default(null).catch(null),
	systemUnitsPending: z.boolean().default(false),
	units: unitSystemSchema.default("metric"),
});

export type Preferences = z.infer<typeof preferencesSchema>;

export type BooleanPreference = {
	[Key in keyof Preferences]-?: Preferences[Key] extends boolean
		? Key
		: never;
}[keyof Preferences];

const PENDING_ACTIVITY_PAUSE = "nightgilt.pending-activity-pause";

function pendingActivityPause(): string | null {
	try {
		return sessionStorage.getItem(PENDING_ACTIVITY_PAUSE);
	} catch {
		return null;
	}
}

function storePendingActivityPause(token: string | null): void {
	try {
		if (token === null) sessionStorage.removeItem(PENDING_ACTIVITY_PAUSE);
		else sessionStorage.setItem(PENDING_ACTIVITY_PAUSE, token);
	} catch {
		// Keep the in-memory revocation when this WebView has no storage.
	}
}

const interruptedActivityPause = pendingActivityPause();

async function recoverActivityPause(
	preferences: Preferences,
): Promise<Preferences> {
	if (
		interruptedActivityPause === null ||
		pendingActivityPause() !== interruptedActivityPause
	)
		return preferences;
	const paused = { ...preferences, incognitoMode: true };
	try {
		if (!preferences.incognitoMode) await writePreferences(paused);
		if (pendingActivityPause() === interruptedActivityPause)
			storePendingActivityPause(null);
	} catch (error) {
		console.error(error);
		toast.error(t("settings.setting.errors.saveFailed"));
		// The interrupted choice is effective for this session even if the
		// native save is still failing. Keep the marker for the next launch.
	}
	return paused;
}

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

// Persist only the coarse cell used by the location APIs, including saved
// places parsed from older preferences that already contain a finer fix.
function coarsePreferences(preferences: Preferences): Preferences {
	const geohash =
		preferences.geohash === null
			? null
			: coarsenGeohash(preferences.geohash);
	let changed = geohash !== preferences.geohash;
	const savedLocations = preferences.savedLocations.map((place) => {
		const cell = coarsenGeohash(place.geohash);
		if (cell === place.geohash) return place;
		changed = true;
		return { ...place, geohash: cell };
	});
	return changed ? { ...preferences, geohash, savedLocations } : preferences;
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
	if (snapped !== undefined) {
		// Precision migration should not wait for the native regional read.
		if (snapped !== stored)
			await writePreferences(snapped).catch(console.error);
		if (!snapped.systemUnitsPending) return snapped;
	}
	const preferences = coarsePreferences(await withSystemUnits(snapped ?? {}));
	if (!preferences.systemUnitsPending)
		await writePreferences(preferences).catch(console.error);
	return preferences;
}

export async function getPreferences(): Promise<Preferences> {
	if (cache !== null) return structuredClone(cache);
	hydrating ??= readFromDisk()
		.then(recoverActivityPause)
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

let pendingProfileViewRevocations = 0;

export function profileViewSharingAllowed(): boolean {
	return (
		pendingProfileViewRevocations === 0 &&
		snapshot.revealProfileViews &&
		!snapshot.incognitoMode &&
		!quietHoursActive(snapshot.quietHours)
	);
}

export function readReceiptSharingAllowed(): boolean {
	return (
		!readReceiptPreferencePending() &&
		snapshot.revealMessageRead &&
		!snapshot.incognitoMode &&
		!quietHoursActive(snapshot.quietHours)
	);
}

export async function setPreferences(
	newValues: Partial<Preferences>,
	canWrite: () => boolean = () => true,
): Promise<void> {
	if (!canWrite()) return;
	const previousPause = pendingActivityPause();
	const pauseToken =
		newValues.incognitoMode === true ? crypto.randomUUID() : null;
	if (pauseToken !== null) storePendingActivityPause(pauseToken);
	let committed = false;
	const scheduleChange = newValues.quietHours !== undefined;
	const finishPresenceRevocation =
		newValues.stayOnline === false ||
		newValues.incognitoMode === true ||
		scheduleChange
			? beginPresenceRevocation()
			: undefined;
	const revokesViews =
		newValues.revealProfileViews === false ||
		newValues.incognitoMode === true ||
		scheduleChange;
	if (revokesViews) pendingProfileViewRevocations++;
	const finishReadPreference =
		newValues.revealMessageRead !== undefined ||
		newValues.incognitoMode !== undefined ||
		scheduleChange
			? beginReadReceiptPreferenceWrite()
			: undefined;
	try {
		await enqueueWrite(async () => {
			const oldValues = await getPreferences();
			if (!canWrite()) return;
			const preferences = preferencesSchema.parse({
				...oldValues,
				...newValues,
				systemUnitsPending:
					oldValues.systemUnitsPending &&
					newValues.units === undefined,
			});
			await writePreferences(preferences);
			committed = true;
			if (canWrite()) publish(preferences);
			if (
				newValues.incognitoMode === false &&
				pendingActivityPause() === previousPause
			)
				storePendingActivityPause(null);
		});
	} finally {
		if (pauseToken !== null && pendingActivityPause() === pauseToken)
			storePendingActivityPause(committed ? null : previousPause);
		if (revokesViews) pendingProfileViewRevocations--;
		finishReadPreference?.();
		finishPresenceRevocation?.();
	}
}

// Read-modify-write inside the write queue, so two quick edits to a list
// preference (saved locations) never drop one another.
export async function updatePreferences(
	update: (current: Preferences) => Partial<Preferences>,
	canWrite: () => boolean = () => true,
): Promise<void> {
	if (!canWrite()) return;
	await enqueueWrite(async () => {
		if (!canWrite()) return;
		const oldValues = await getPreferences();
		if (!canWrite()) return;
		const preferences = preferencesSchema.parse({
			...oldValues,
			...update(oldValues),
		});
		await writePreferences(preferences);
		if (canWrite()) publish(preferences);
	});
}

async function resetToDefaults(): Promise<void> {
	const pause = pendingActivityPause();
	await enqueueWrite(async () => {
		const preferences = await withSystemUnits({});
		await writePreferences(preferences);
		publish(preferences);
		if (pendingActivityPause() === pause) storePendingActivityPause(null);
	});
	window.location.reload();
}

const accountPreferenceKeys = [
	"autoUpdateLocation",
	"geohash",
	"exploreGeohash",
	"gridSearchFilters",
	"hiddenInbox",
	"quickReplies",
	"replyRules",
	"notificationsEnabled",
	"quietHours",
	"revealMessageRead",
	"revealProfileViews",
	"rightNowFeedFilters",
	"savedLocations",
] as const;

export async function clearAccountPreferences(): Promise<void> {
	const pause = pendingActivityPause();
	await enqueueWrite(async () => {
		const kept: Partial<Preferences> = { ...(await getPreferences()) };
		for (const key of accountPreferenceKeys) delete kept[key];
		const preferences = preferencesSchema.parse(kept);
		publish(preferences);
		await writePreferences(preferences);
		if (pendingActivityPause() === pause) storePendingActivityPause(null);
	});
}
