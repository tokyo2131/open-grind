import { describe, expect, it } from "vitest";

import { coarsenGeohash, encodeGeohash } from "#lib/model/geohash.ts";
import {
	SAVED_LOCATION_LIMIT,
	savedLocationAt,
	savedLocationCenter,
	SavedLocationError,
	savedLocationsSchema,
	withMovedLocation,
	withoutLocation,
	withRenamedLocation,
	withReorderedLocation,
	withSavedLocation,
} from "./saved-locations";

const MANCHESTER = { lat: 53.48095, lon: -2.23743 };
const LONDON = { lat: 51.50735, lon: -0.12776 };

describe("saved locations", () => {
	it("stores only the coarse cell the location APIs share", () => {
		const [entry] = withSavedLocation([], {
			name: "  Home   base ",
			coordinates: MANCHESTER,
		});
		expect(entry?.name).toBe("Home base");
		expect(entry?.geohash).toBe(coarsenGeohash(encodeGeohash(MANCHESTER)));
		expect(entry?.geohash).not.toBe(encodeGeohash(MANCHESTER));
	});

	it("renames instead of duplicating a place saved in the same cell", () => {
		const once = withSavedLocation([], {
			name: "Home",
			coordinates: MANCHESTER,
		});
		const twice = withSavedLocation(once, {
			name: "Flat",
			coordinates: { lat: MANCHESTER.lat + 0.0001, lon: MANCHESTER.lon },
		});
		expect(twice).toHaveLength(1);
		expect(twice[0]?.name).toBe("Flat");
		expect(twice[0]?.id).toBe(once[0]?.id);
	});

	it("rejects empty names and a full list", () => {
		expect(() =>
			withSavedLocation([], { name: "   ", coordinates: LONDON }),
		).toThrow(SavedLocationError);
		let list = withSavedLocation([], { name: "0", coordinates: LONDON });
		for (let i = 1; i < SAVED_LOCATION_LIMIT; i++) {
			list = withSavedLocation(list, {
				name: String(i),
				coordinates: { lat: i, lon: i },
			});
		}
		expect(() =>
			withSavedLocation(list, {
				name: "one more",
				coordinates: MANCHESTER,
			}),
		).toThrow(expect.objectContaining({ reason: "full" }));
	});

	it("edits a saved place: rename, move, reorder and remove", () => {
		let list = withSavedLocation([], { name: "A", coordinates: LONDON });
		list = withSavedLocation(list, { name: "B", coordinates: MANCHESTER });
		const [a, b] = list;
		if (!a || !b) throw new Error("missing entries");

		list = withRenamedLocation(list, { id: a.id, name: "Work" });
		expect(list[0]?.name).toBe("Work");
		expect(() => withRenamedLocation(list, { id: a.id, name: "" })).toThrow(
			SavedLocationError,
		);

		list = withMovedLocation(list, { id: a.id, coordinates: MANCHESTER });
		expect(list[0]?.geohash).toBe(b.geohash);
		expect(savedLocationCenter(list[0]!).lat).toBeCloseTo(
			MANCHESTER.lat,
			2,
		);

		list = withReorderedLocation(list, { id: b.id, offset: -1 });
		expect(list.map((entry) => entry.name)).toEqual(["B", "Work"]);
		expect(
			withReorderedLocation(list, { id: b.id, offset: -1 }).map(
				(entry) => entry.name,
			),
		).toEqual(["B", "Work"]);

		list = withoutLocation(list, b.id);
		expect(list.map((entry) => entry.name)).toEqual(["Work"]);
	});

	it("finds the saved place under a pin", () => {
		const list = withSavedLocation([], {
			name: "Home",
			coordinates: MANCHESTER,
		});
		expect(savedLocationAt(list, MANCHESTER)?.name).toBe("Home");
		expect(savedLocationAt(list, LONDON)).toBeUndefined();
		expect(savedLocationAt(list, undefined)).toBeUndefined();
	});

	it("drops a corrupt stored list rather than failing to load", () => {
		expect(savedLocationsSchema.parse([{ nope: true }])).toEqual([]);
		expect(savedLocationsSchema.parse(undefined)).toEqual([]);
	});
});
