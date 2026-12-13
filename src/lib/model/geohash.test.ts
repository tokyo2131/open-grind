import { describe, expect, it } from "vitest";

import {
	coarsenGeohash,
	decodeGeohash,
	encodeGeohash,
	geohashBounds,
	geohashContains,
	geohashesCoveringBounds,
	geohashNeighbors,
	geohashPrefixSchema,
	geohashSchema,
	normalizeCoordinates,
} from "#lib/model/geohash.ts";

describe("geohashSchema", () => {
	it("accepts twelve-character base32 geohashes", () => {
		expect(geohashSchema.parse("u2fkb88pbpbp")).toBe("u2fkb88pbpbp");
	});

	it("rejects invalid precision and excluded characters", () => {
		expect(geohashSchema.safeParse("u2fkb88pbpb").success).toBe(false);
		expect(geohashSchema.safeParse("u2fkb88pbpbi").success).toBe(false);
	});

	it("accepts uppercase and surrounding whitespace as the lowercase hash", () => {
		expect(geohashSchema.parse("  U2FKB88PBPBP\n")).toBe("u2fkb88pbpbp");
		expect(geohashPrefixSchema.parse("  U2Fk ")).toBe("u2fk");
	});
});

describe("encodeGeohash and decodeGeohash", () => {
	it("round-trips coordinates within the encoded error bounds", () => {
		const lat = 42.6977;
		const lon = 23.3219;
		const hash = encodeGeohash({ lat, lon });
		const decoded = decodeGeohash(hash);

		expect(hash).toHaveLength(12);
		expect(Math.abs(decoded.lat - lat)).toBeLessThanOrEqual(decoded.latErr);
		expect(Math.abs(decoded.lon - lon)).toBeLessThanOrEqual(decoded.lonErr);
	});

	it("decodes uppercase hashes and rejects invalid characters", () => {
		expect(decodeGeohash("U2FKB88PBPBP").lat).toBeCloseTo(
			decodeGeohash("u2fkb88pbpbp").lat,
		);
		expect(() => decodeGeohash("u2fkb88pbpbi")).toThrow(
			"Invalid geohash char: i",
		);
	});

	it("matches published geohashes", () => {
		expect(
			encodeGeohash({ lat: 42.6, lon: -5.6 }).startsWith("ezs42"),
		).toBe(true);
		expect(
			encodeGeohash({ lat: 57.64911, lon: 10.40744 }).startsWith(
				"u4pruydqqvj",
			),
		).toBe(true);
	});

	it("re-encodes every cell center as the same hash", () => {
		const alphabet = "0123456789bcdefghjkmnpqrstuvwxyz";
		for (const a of alphabet) {
			for (const b of alphabet) {
				const hash = `${a}${b}`.padEnd(12, "0");
				const { lat, lon } = decodeGeohash(hash);
				expect(encodeGeohash({ lat, lon })).toBe(hash);
			}
		}
	});

	it("wraps world-copy longitudes and rejects coordinates that are not a place", () => {
		expect(encodeGeohash({ lat: 52.52, lon: 373 })).toBe(
			encodeGeohash({ lat: 52.52, lon: 13 }),
		);
		expect(encodeGeohash({ lat: 0, lon: 180 })).toBe(
			encodeGeohash({ lat: 0, lon: -180 }),
		);
		expect(normalizeCoordinates({ lat: 90.0000001, lon: 0 })).toEqual({
			lat: 90,
			lon: 0,
		});
		expect(() => encodeGeohash({ lat: Number.NaN, lon: 0 })).toThrow(
			"Invalid coordinates",
		);
		expect(() => encodeGeohash({ lat: 91, lon: 0 })).toThrow(
			"Invalid coordinates",
		);
	});

	it.each([
		{ lat: 90, lon: 0 },
		{ lat: -90, lon: 0 },
		{ lat: 0, lon: 179.999999 },
		{ lat: 0, lon: -179.999999 },
	])("keeps $lat, $lon inside the cell it encodes", ({ lat, lon }) => {
		const hash = encodeGeohash({ lat, lon });
		const decoded = decodeGeohash(hash);
		expect(
			Math.abs(decoded.lat - Math.min(90, Math.max(-90, lat))),
		).toBeLessThanOrEqual(decoded.latErr + 1e-9);
		expect(geohashContains({ hash, lat, lon })).toBe(true);
	});
});

describe("coarsenGeohash", () => {
	it("keeps the value on a ~110m grid, matching the official app", () => {
		const exact = encodeGeohash({ lat: 52.5200123, lon: 13.4050456 });
		const coarse = coarsenGeohash(exact);

		expect(coarse).toHaveLength(12);
		expect(geohashSchema.safeParse(coarse).success).toBe(true);
		expect(coarse).not.toBe(exact);

		const decoded = decodeGeohash(coarse);
		expect(decoded.lat).toBeCloseTo(52.52, 6);
		expect(decoded.lon).toBeCloseTo(13.405, 6);
	});

	it("collapses fixes that share a rounded cell to one value", () => {
		const a = coarsenGeohash(
			encodeGeohash({ lat: 52.52001, lon: 13.40501 }),
		);
		const b = coarsenGeohash(
			encodeGeohash({ lat: 52.52048, lon: 13.40549 }),
		);
		expect(a).toBe(b);
	});

	it("is idempotent", () => {
		const once = coarsenGeohash(
			encodeGeohash({ lat: 42.6977, lon: 23.3219 }),
		);
		expect(coarsenGeohash(once)).toBe(once);
	});

	it("handles southern and western hemispheres", () => {
		const decoded = decodeGeohash(
			coarsenGeohash(encodeGeohash({ lat: -33.86881, lon: -151.20929 })),
		);
		expect(decoded.lat).toBeCloseTo(-33.869, 6);
		expect(decoded.lon).toBeCloseTo(-151.209, 6);
	});

	it("rounds halfway coordinates toward +∞ instead of the neighboring cell", () => {
		for (const [lon, expected] of [
			[4.0005, 4.001],
			[8.0005, 8.001],
			[16.0005, 16.001],
			[32.0005, 32.001],
			[52.5205, 52.521],
			[-4.0005, -4],
			[-33.8685, -33.868],
			[-131.0705, -131.07],
		] as const) {
			const decoded = decodeGeohash(
				coarsenGeohash(encodeGeohash({ lat: 10, lon })),
			);
			expect(decoded.lon).toBeCloseTo(expected, 6);
		}
	});

	it("gives both sides of the antimeridian the same coarse cell", () => {
		const east = coarsenGeohash(encodeGeohash({ lat: 0, lon: 179.9996 }));
		const west = coarsenGeohash(encodeGeohash({ lat: 0, lon: -179.9996 }));
		expect(east).toBe(west);
		const decoded = decodeGeohash(east);
		expect(Math.abs(decoded.lon)).toBeCloseTo(180, 3);
	});
});

describe("geohash neighbors and bounds", () => {
	it("puts a point just outside a cell into that side's neighbor", () => {
		const hash = encodeGeohash({ lat: 52.52, lon: 13.405, precision: 5 });
		const bounds = geohashBounds(hash);
		const neighbors = geohashNeighbors(hash);
		const midLat = (bounds.south + bounds.north) / 2;
		const width = bounds.east - bounds.west;
		const east = { lat: midLat, lon: bounds.east + width / 2 };

		expect(neighbors.e).not.toBeNull();
		expect(geohashContains({ hash, ...east })).toBe(false);
		expect(geohashContains({ hash: neighbors.e!, ...east })).toBe(true);
		expect(geohashNeighbors(neighbors.e!).w).toBe(hash);
	});

	it("wraps the eastern neighbor across the antimeridian and stops at the poles", () => {
		const eastern = encodeGeohash({ lat: 0, lon: 170, precision: 1 });
		const western = geohashNeighbors(eastern).e;
		expect(western).not.toBeNull();
		expect(geohashContains({ hash: western!, lat: 0, lon: -160 })).toBe(
			true,
		);
		expect(geohashNeighbors(western!).w).toBe(eastern);

		expect(
			geohashNeighbors(encodeGeohash({ lat: 90, lon: 0, precision: 1 }))
				.n,
		).toBeNull();
		expect(
			geohashNeighbors(encodeGeohash({ lat: -90, lon: 0, precision: 1 }))
				.s,
		).toBeNull();
	});

	it("covers every cell a box touches, including across the antimeridian", () => {
		const hash = encodeGeohash({ lat: 52.52, lon: 13.405, precision: 4 });
		const bounds = geohashBounds(hash);
		const covered = geohashesCoveringBounds({
			south: bounds.south,
			north: bounds.north + (bounds.north - bounds.south) / 2,
			west: bounds.west,
			east: bounds.east + (bounds.east - bounds.west) / 2,
			precision: 4,
		});
		const neighbors = geohashNeighbors(hash);

		expect(covered).toEqual(
			expect.arrayContaining([
				hash,
				neighbors.n,
				neighbors.e,
				neighbors.ne,
			]),
		);
		for (const cell of covered) {
			const cellBounds = geohashBounds(cell);
			expect(cellBounds.north).toBeGreaterThanOrEqual(bounds.south);
			expect(cellBounds.south).toBeLessThanOrEqual(
				bounds.north + (bounds.north - bounds.south) / 2,
			);
		}

		const crossing = geohashesCoveringBounds({
			south: -10,
			north: 10,
			west: 170,
			east: -170,
			precision: 1,
		});
		expect(
			crossing.some((cell) =>
				geohashContains({ hash: cell, lat: 0, lon: 175 }),
			),
		).toBe(true);
		expect(
			crossing.some((cell) =>
				geohashContains({ hash: cell, lat: 0, lon: -175 }),
			),
		).toBe(true);
	});

	it("covers the antimeridian cell whether the box says 180 or -180", () => {
		const onMeridian = encodeGeohash({ lat: 0, lon: 180, precision: 1 });
		const at180 = geohashesCoveringBounds({
			south: -10,
			north: 10,
			west: 180,
			east: 180,
			precision: 1,
		});
		const atMinus180 = geohashesCoveringBounds({
			south: -10,
			north: 10,
			west: -180,
			east: -180,
			precision: 1,
		});
		expect(at180).toEqual(atMinus180);
		expect(at180).toContain(onMeridian);

		const upTo180 = geohashesCoveringBounds({
			south: -10,
			north: 10,
			west: 170,
			east: 180,
			precision: 1,
		});
		expect(upTo180).toContain(onMeridian);
		expect(upTo180).toContain(
			encodeGeohash({ lat: 0, lon: 175, precision: 1 }),
		);
	});
});
