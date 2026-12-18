import z from "zod";

import {
	coarsenGeohash,
	type Coordinates,
	decodeGeohash,
	encodeGeohash,
	geohashSchema,
} from "#lib/model/geohash.ts";

// Saved places live on this device only. Each keeps the same ~110 m cell the
// location APIs share (see coarsenGeohash), never a finer fix, so a saved list
// discloses nothing more precise than browsing from there already does.

export const SAVED_LOCATION_LIMIT = 20;
export const SAVED_LOCATION_NAME_MAX = 40;

export const savedLocationSchema = z.object({
	id: z.string().min(1),
	name: z.string().trim().min(1).max(SAVED_LOCATION_NAME_MAX),
	geohash: geohashSchema,
});

export type SavedLocation = z.infer<typeof savedLocationSchema>;

export const savedLocationsSchema = z
	.array(savedLocationSchema)
	.max(SAVED_LOCATION_LIMIT)
	.default([])
	.catch([]);

function cleanName(name: string): string {
	return name.trim().replace(/\s+/g, " ").slice(0, SAVED_LOCATION_NAME_MAX);
}

export function savedLocationCell(coordinates: Coordinates): string {
	return coarsenGeohash(encodeGeohash(coordinates));
}

function newId(): string {
	return (
		globalThis.crypto?.randomUUID?.() ??
		`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
	);
}

export class SavedLocationError extends Error {
	constructor(readonly reason: "empty-name" | "full") {
		super(reason);
	}
}

export function withSavedLocation(
	list: readonly SavedLocation[],
	{ name, coordinates }: { name: string; coordinates: Coordinates },
): SavedLocation[] {
	const cleaned = cleanName(name);
	if (!cleaned) throw new SavedLocationError("empty-name");
	const geohash = savedLocationCell(coordinates);
	const sameCell = list.findIndex((entry) => entry.geohash === geohash);
	if (sameCell !== -1) {
		return list.map((entry, index) =>
			index === sameCell ? { ...entry, name: cleaned } : entry,
		);
	}
	if (list.length >= SAVED_LOCATION_LIMIT) {
		throw new SavedLocationError("full");
	}
	return [...list, { id: newId(), name: cleaned, geohash }];
}

export function withRenamedLocation(
	list: readonly SavedLocation[],
	{ id, name }: { id: string; name: string },
): SavedLocation[] {
	const cleaned = cleanName(name);
	if (!cleaned) throw new SavedLocationError("empty-name");
	return list.map((entry) =>
		entry.id === id ? { ...entry, name: cleaned } : entry,
	);
}

export function withMovedLocation(
	list: readonly SavedLocation[],
	{ id, coordinates }: { id: string; coordinates: Coordinates },
): SavedLocation[] {
	const geohash = savedLocationCell(coordinates);
	return list.map((entry) =>
		entry.id === id ? { ...entry, geohash } : entry,
	);
}

export function withoutLocation(
	list: readonly SavedLocation[],
	id: string,
): SavedLocation[] {
	return list.filter((entry) => entry.id !== id);
}

export function withReorderedLocation(
	list: readonly SavedLocation[],
	{ id, offset }: { id: string; offset: -1 | 1 },
): SavedLocation[] {
	const from = list.findIndex((entry) => entry.id === id);
	const to = from + offset;
	if (from === -1 || to < 0 || to >= list.length) return [...list];
	const next = [...list];
	const [moved] = next.splice(from, 1);
	if (moved) next.splice(to, 0, moved);
	return next;
}

export function savedLocationCenter(entry: SavedLocation): Coordinates {
	const { lat, lon } = decodeGeohash(entry.geohash);
	return { lat, lon };
}

export function savedLocationAt(
	list: readonly SavedLocation[],
	coordinates: Coordinates | undefined,
): SavedLocation | undefined {
	if (!coordinates) return undefined;
	const geohash = savedLocationCell(coordinates);
	return list.find((entry) => entry.geohash === geohash);
}
