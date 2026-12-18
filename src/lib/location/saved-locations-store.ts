import {
	accountEpoch,
	isAccountEpochCurrent,
} from "#lib/api/account-caches.ts";
import {
	preferencesSnapshot,
	updatePreferences,
} from "#lib/app-data/preferences.svelte.ts";
import type { Coordinates } from "#lib/model/geohash.ts";
import {
	type SavedLocation,
	withMovedLocation,
	withoutLocation,
	withRenamedLocation,
	withReorderedLocation,
	withSavedLocation,
} from "./saved-locations";

export function savedLocations(): readonly SavedLocation[] {
	return preferencesSnapshot().savedLocations ?? [];
}

function edit(
	change: (list: readonly SavedLocation[]) => SavedLocation[],
): Promise<void> {
	const owner = accountEpoch();
	return updatePreferences(
		(current) => ({ savedLocations: change(current.savedLocations ?? []) }),
		() => isAccountEpochCurrent(owner),
	);
}

export function saveLocation(entry: {
	name: string;
	coordinates: Coordinates;
}): Promise<void> {
	return edit((list) => withSavedLocation(list, entry));
}

export function renameSavedLocation(entry: {
	id: string;
	name: string;
}): Promise<void> {
	return edit((list) => withRenamedLocation(list, entry));
}

export function moveSavedLocation(entry: {
	id: string;
	coordinates: Coordinates;
}): Promise<void> {
	return edit((list) => withMovedLocation(list, entry));
}

export function reorderSavedLocation(entry: {
	id: string;
	offset: -1 | 1;
}): Promise<void> {
	return edit((list) => withReorderedLocation(list, entry));
}

export function removeSavedLocation(id: string): Promise<void> {
	return edit((list) => withoutLocation(list, id));
}
