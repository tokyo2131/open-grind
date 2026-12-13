import { describe, expect, it } from "vitest";

import { distanceMeters } from "./distance";

const BERLIN = { lat: 52.52, lon: 13.405 };

describe("distanceMeters", () => {
	it("is zero for the same point", () => {
		expect(distanceMeters({ from: BERLIN, to: BERLIN })).toBe(0);
	});

	it("measures a known north-south offset", () => {
		const to = { lat: BERLIN.lat + 1 / 111.32 / 1000, lon: BERLIN.lon };
		expect(distanceMeters({ from: BERLIN, to })).toBeCloseTo(1, 1);
	});

	it("narrows longitude degrees away from the equator", () => {
		const equator = distanceMeters({
			from: { lat: 0, lon: 0 },
			to: { lat: 0, lon: 1 },
		});
		const north = distanceMeters({
			from: { lat: 60, lon: 0 },
			to: { lat: 60, lon: 1 },
		});
		expect(north).toBeLessThan(equator);
		expect(north / equator).toBeCloseTo(0.5, 2);
	});

	it("is symmetric and sign-agnostic", () => {
		const a = { lat: -33.8688, lon: -151.2093 };
		const b = { lat: -33.87, lon: -151.21 };
		expect(distanceMeters({ from: a, to: b })).toBeCloseTo(
			distanceMeters({ from: b, to: a }),
			6,
		);
	});

	it("measures the short arc across the antimeridian", () => {
		const east = { lat: 0, lon: 179.9997 };
		const west = { lat: 0, lon: -179.9997 };
		expect(distanceMeters({ from: east, to: west })).toBeCloseTo(67, 0);
		expect(distanceMeters({ from: east, to: west })).toBeCloseTo(
			distanceMeters({ from: west, to: east }),
			6,
		);
		expect(
			distanceMeters({
				from: { lat: 0, lon: 180 },
				to: { lat: 0, lon: -180 },
			}),
		).toBe(0);
	});

	it("does not treat a longitude swing at the pole as a journey", () => {
		expect(
			distanceMeters({
				from: { lat: 90, lon: 0 },
				to: { lat: 90, lon: 180 },
			}),
		).toBeLessThan(1);
	});

	it("returns NaN when a coordinate is missing", () => {
		expect(
			distanceMeters({
				from: BERLIN,
				to: { lat: Number.NaN, lon: BERLIN.lon },
			}),
		).toBeNaN();
	});
});
