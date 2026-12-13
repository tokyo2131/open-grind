import { OSM_MAX_ZOOM } from "#lib/components/location-chooser/constants.ts";
import { approximateRadiusMeters } from "./post-form";

const EQUATOR_METERS = 40_075_016.686;
const TILE_PIXELS = 256;
// Web Mercator is undefined at the poles. Past this, cos(latitude) collapses
// the preview to zoom 0 and a scale of 0.
const WEB_MERCATOR_MAX_LATITUDE = 85.05112878;

type AccuracyMapView = { zoom: number; scale: number };

export function accuracyMapView({
	locationRadius,
	latitude,
	circleDiameterPx,
}: {
	locationRadius: number;
	latitude: number;
	circleDiameterPx: number;
}): AccuracyMapView {
	const clampedLatitude = Math.min(
		WEB_MERCATOR_MAX_LATITUDE,
		Math.max(-WEB_MERCATOR_MAX_LATITUDE, latitude),
	);
	const metersPerPixel =
		(2 * approximateRadiusMeters({ locationRadius })) / circleDiameterPx;
	const exactZoom = Math.log2(
		(EQUATOR_METERS * Math.cos((clampedLatitude * Math.PI) / 180)) /
			(TILE_PIXELS * metersPerPixel),
	);
	if (!Number.isFinite(exactZoom)) return { zoom: 0, scale: 1 };
	const zoom = Math.min(OSM_MAX_ZOOM, Math.max(0, Math.ceil(exactZoom)));
	return { zoom, scale: 2 ** (exactZoom - zoom) };
}
