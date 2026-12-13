import {
	coarsenGeohash,
	decodeGeohash,
	encodeGeohash,
} from "#lib/model/geohash.ts";
import type { Coordinates } from "#lib/location/location-request.svelte.ts";

/** The point `coarsenGeohash` restores: the same ~110 m cell, not the raw fix. */
export function approximateCoordinates(point: Coordinates): Coordinates {
	const { lat, lon } = decodeGeohash(coarsenGeohash(encodeGeohash(point)));
	return { lat, lon };
}
