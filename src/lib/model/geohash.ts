import z from "zod";

export const GEOHASH_PRECISION = 12;

const geohashCharacters = /^[0-9b-hjkmnp-z]+$/;

const geohashText = z.string().trim().toLowerCase();

export const geohashSchema = geohashText
	.length(GEOHASH_PRECISION)
	.regex(geohashCharacters);

export const geohashPrefixSchema = geohashText
	.min(1)
	.max(GEOHASH_PRECISION)
	.regex(geohashCharacters);

const BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz";

const LATITUDE_SLACK_DEGREES = 1e-6;
const LONGITUDE_LIMIT_DEGREES = 180 * 3;
const MICRODEGREES = 1_000_000;
const COARSE_STEPS_PER_DEGREE = 1000;
const MAX_COVERED_CELLS = 4096;

export type Coordinates = { lat: number; lon: number };

export type GeohashBounds = {
	south: number;
	north: number;
	west: number;
	east: number;
};

export type GeohashNeighbors = {
	n: string | null;
	s: string | null;
	e: string | null;
	w: string | null;
	ne: string | null;
	nw: string | null;
	se: string | null;
	sw: string | null;
};

function assertPrecision(precision: number): void {
	if (
		!Number.isInteger(precision) ||
		precision < 1 ||
		precision > GEOHASH_PRECISION
	) {
		throw new Error("Invalid geohash precision");
	}
}

// ±180 are the same meridian. One encoding keeps the coarse cell from
// splitting into two hashes across the antimeridian.
function canonicalLongitude(lon: number): number {
	if (lon === 180 || lon === -180) return -180;
	if (lon > -180 && lon < 180) return lon;
	const wrapped = ((((lon + 180) % 360) + 360) % 360) - 180;
	return wrapped === 180 ? -180 : wrapped;
}

export function normalizeCoordinates({ lat, lon }: Coordinates): Coordinates {
	if (
		!Number.isFinite(lat) ||
		!Number.isFinite(lon) ||
		Math.abs(lat) > 90 + LATITUDE_SLACK_DEGREES ||
		Math.abs(lon) > LONGITUDE_LIMIT_DEGREES
	) {
		throw new Error("Invalid coordinates");
	}
	return {
		lat: Math.min(90, Math.max(-90, lat)),
		lon: canonicalLongitude(lon),
	};
}

export function encodeGeohash({
	lat,
	lon,
	precision = GEOHASH_PRECISION,
}: Coordinates & { precision?: number }): string {
	assertPrecision(precision);
	const point = normalizeCoordinates({ lat, lon });
	let latLo = -90,
		latHi = 90;
	let lonLo = -180,
		lonHi = 180;
	let hash = "";
	let bits = 0,
		bit = 0,
		even = true;

	while (hash.length < precision) {
		if (even) {
			const mid = (lonLo + lonHi) / 2;
			if (point.lon >= mid) {
				bits = (bits << 1) | 1;
				lonLo = mid;
			} else {
				bits = bits << 1;
				lonHi = mid;
			}
		} else {
			const mid = (latLo + latHi) / 2;
			if (point.lat >= mid) {
				bits = (bits << 1) | 1;
				latLo = mid;
			} else {
				bits = bits << 1;
				latHi = mid;
			}
		}
		even = !even;
		if (++bit === 5) {
			hash += BASE32[bits];
			bits = 0;
			bit = 0;
		}
	}
	return hash;
}

type DecodedGeohash = GeohashBounds & {
	lat: number;
	lon: number;
	latErr: number;
	lonErr: number;
};

function decodeBounds(hash: string): DecodedGeohash {
	let latLo = -90,
		latHi = 90;
	let lonLo = -180,
		lonHi = 180;
	let even = true;

	for (const ch of hash.toLowerCase()) {
		const idx = BASE32.indexOf(ch);
		if (idx < 0) throw new Error(`Invalid geohash char: ${ch}`);
		for (let b = 4; b >= 0; b--) {
			const bit = (idx >> b) & 1;
			if (even) {
				const mid = (lonLo + lonHi) / 2;
				if (bit) lonLo = mid;
				else lonHi = mid;
			} else {
				const mid = (latLo + latHi) / 2;
				if (bit) latLo = mid;
				else latHi = mid;
			}
			even = !even;
		}
	}
	return {
		lat: (latLo + latHi) / 2,
		lon: (lonLo + lonHi) / 2,
		latErr: (latHi - latLo) / 2,
		lonErr: (lonHi - lonLo) / 2,
		south: latLo,
		north: latHi,
		west: lonLo,
		east: lonHi,
	};
}

export function decodeGeohash(hash: string): {
	lat: number;
	lon: number;
	latErr: number;
	lonErr: number;
} {
	const { lat, lon, latErr, lonErr } = decodeBounds(hash);
	return { lat, lon, latErr, lonErr };
}

export function geohashBounds(hash: string): GeohashBounds {
	const { south, north, west, east } = decodeBounds(hash);
	return { south, north, west, east };
}

export function geohashContains({
	hash,
	lat,
	lon,
}: {
	hash: string;
	lat: number;
	lon: number;
}): boolean {
	assertPrecision(hash.length);
	return (
		encodeGeohash({ lat, lon, precision: hash.length }) ===
		hash.toLowerCase()
	);
}

function neighborAt({
	bounds,
	precision,
	latSteps,
	lonSteps,
}: {
	bounds: GeohashBounds;
	precision: number;
	latSteps: number;
	lonSteps: number;
}): string | null {
	const latStep = bounds.north - bounds.south;
	const lonStep = bounds.east - bounds.west;
	let lat = (bounds.south + bounds.north) / 2 + latSteps * latStep;
	const lon = (bounds.west + bounds.east) / 2 + lonSteps * lonStep;
	if (lat > 90 && lat - 90 < 1e-9) lat = 90;
	if (lat < -90 && -90 - lat < 1e-9) lat = -90;
	if (lat > 90 || lat < -90) return null;
	return encodeGeohash({ lat, lon, precision });
}

export function geohashNeighbors(hash: string): GeohashNeighbors {
	assertPrecision(hash.length);
	const bounds = geohashBounds(hash);
	const precision = hash.length;
	const at = (latSteps: number, lonSteps: number) =>
		neighborAt({ bounds, precision, latSteps, lonSteps });
	return {
		n: at(1, 0),
		s: at(-1, 0),
		e: at(0, 1),
		w: at(0, -1),
		ne: at(1, 1),
		nw: at(1, -1),
		se: at(-1, 1),
		sw: at(-1, -1),
	};
}

function boundsIntersect(cell: GeohashBounds, box: GeohashBounds): boolean {
	return (
		cell.north >= box.south &&
		cell.south <= box.north &&
		cell.east >= box.west &&
		cell.west <= box.east
	);
}

function coverSpan({
	south,
	north,
	west,
	east,
	precision,
	found,
}: GeohashBounds & { precision: number; found: Set<string> }): void {
	const queue = [encodeGeohash({ lat: south, lon: west, precision })];
	const seen = new Set<string>();
	const box = { south, north, west, east };
	while (queue.length > 0) {
		const cell = queue.pop();
		if (cell === undefined || seen.has(cell)) continue;
		seen.add(cell);
		if (!boundsIntersect(geohashBounds(cell), box)) continue;
		found.add(cell);
		if (found.size > MAX_COVERED_CELLS) {
			throw new Error("Bounds cover too many geohash cells");
		}
		for (const next of Object.values(geohashNeighbors(cell))) {
			if (next !== null && !seen.has(next)) queue.push(next);
		}
	}
}

export function geohashesCoveringBounds({
	south,
	north,
	west,
	east,
	precision,
}: GeohashBounds & { precision: number }): string[] {
	assertPrecision(precision);
	if (
		!Number.isFinite(south) ||
		!Number.isFinite(north) ||
		!Number.isFinite(west) ||
		!Number.isFinite(east) ||
		south > north
	) {
		throw new Error("Invalid bounds");
	}
	const found = new Set<string>();
	// Encode maps +180 onto −180. Compare the box in that same space, or a
	// box that ends on the antimeridian misses the cell that contains it.
	const westC = canonicalLongitude(west);
	const eastC = canonicalLongitude(east);
	const spans =
		westC <= eastC
			? [{ west: westC, east: eastC }]
			: [
					{ west: westC, east: 180 },
					{ west: -180, east: eastC },
				];
	for (const span of spans) {
		coverSpan({ south, north, ...span, precision, found });
	}
	return [...found].sort();
}

// Round half toward +∞ to 0.001°, via microdegrees. `degrees * 1000` is not
// exact for many halfway values (4.0005 * 1000 === 4000.4999999999995), and a
// precision-12 cell center sits ~2cm off the original point, which is enough
// to fall into the neighboring 110m cell.
function toCoarseGrid(degrees: number): number {
	const negative = degrees < 0;
	const micro = Math.round(Math.abs(degrees) * MICRODEGREES);
	const milli = Math.floor(micro / COARSE_STEPS_PER_DEGREE);
	const remainder = micro % COARSE_STEPS_PER_DEGREE;
	const roundAway =
		remainder > COARSE_STEPS_PER_DEGREE / 2 ||
		(remainder === COARSE_STEPS_PER_DEGREE / 2 && !negative);
	const rounded = milli + (roundAway ? 1 : 0);
	if (rounded === 0) return 0;
	return (negative ? -rounded : rounded) / COARSE_STEPS_PER_DEGREE;
}

export function coarsenGeohash(hash: string): string {
	const { lat, lon } = decodeGeohash(hash);
	return encodeGeohash({ lat: toCoarseGrid(lat), lon: toCoarseGrid(lon) });
}
