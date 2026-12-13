import type { Coordinates } from "./location-request.svelte";

const EARTH_RADIUS_METERS = 6_371_000;
const RADIANS_PER_DEGREE = Math.PI / 180;

// Shortest longitude arc. A fix just west of 180° is meters from one just
// east of -180°, not a trip around the world.
function wrapDeltaDegrees(delta: number): number {
	return ((((delta + 180) % 360) + 360) % 360) - 180;
}

export function distanceMeters({
	from,
	to,
}: {
	from: Coordinates;
	to: Coordinates;
}): number {
	if (
		!Number.isFinite(from.lat) ||
		!Number.isFinite(from.lon) ||
		!Number.isFinite(to.lat) ||
		!Number.isFinite(to.lon)
	) {
		return Number.NaN;
	}
	const meanLat = ((from.lat + to.lat) / 2) * RADIANS_PER_DEGREE;
	const deltaLat = (to.lat - from.lat) * RADIANS_PER_DEGREE;
	const deltaLon =
		wrapDeltaDegrees(to.lon - from.lon) *
		RADIANS_PER_DEGREE *
		Math.cos(meanLat);
	return Math.hypot(deltaLat, deltaLon) * EARTH_RADIUS_METERS;
}
