import { describe, expect, it } from "vitest";

import {
	coarsenGeohash,
	decodeGeohash,
	encodeGeohash,
} from "#lib/model/geohash.ts";
import { approximateCoordinates } from "./approximate-location";

describe("approximateCoordinates", () => {
	it("snaps a fix onto the same cell as coarsenGeohash", () => {
		const exact = { lat: 52.5200123, lon: 13.4050456 };
		const shared = approximateCoordinates(exact);
		const cell = decodeGeohash(coarsenGeohash(encodeGeohash(exact)));

		expect(shared).toEqual({ lat: cell.lat, lon: cell.lon });
		expect(encodeGeohash(shared)).toBe(
			coarsenGeohash(encodeGeohash(exact)),
		);
		expect(encodeGeohash(shared)).not.toBe(encodeGeohash(exact));
	});

	it("collapses nearby fixes in one ~110 m cell and leaves that cell in place", () => {
		const a = approximateCoordinates({ lat: 52.52001, lon: 13.40501 });
		const b = approximateCoordinates({ lat: 52.52048, lon: 13.40549 });

		expect(a).toEqual(b);
		expect(approximateCoordinates(a)).toEqual(a);
	});

	it("snaps southern and western fixes the same way", () => {
		const shared = approximateCoordinates({
			lat: -33.86881,
			lon: -151.20929,
		});
		const cell = decodeGeohash(
			coarsenGeohash(encodeGeohash({ lat: -33.86881, lon: -151.20929 })),
		);

		expect(shared.lat).toBeCloseTo(cell.lat, 8);
		expect(shared.lon).toBeCloseTo(cell.lon, 8);
		expect(shared.lat).toBeCloseTo(-33.869, 3);
		expect(shared.lon).toBeCloseTo(-151.209, 3);
	});
});
