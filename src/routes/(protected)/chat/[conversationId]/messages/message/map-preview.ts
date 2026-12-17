import { OSM_TILE_URL } from "#lib/components/location-chooser/constants.ts";

export const MAP_PREVIEW_ZOOM = 15;
export const MAP_PREVIEW_WIDTH = 240;
export const MAP_PREVIEW_HEIGHT = 120;
const TILE = 256;

export type PreviewTile = {
	readonly url: string;
	/** Offset of the tile's top-left corner inside the preview, in CSS px. */
	readonly left: number;
	readonly top: number;
};

function tileUrl(z: number, x: number, y: number): string {
	return OSM_TILE_URL.replace("{z}", String(z))
		.replace("{x}", String(x))
		.replace("{y}", String(y));
}

/** Web-Mercator world pixel of a coordinate at `zoom`. */
export function worldPixel(
	lat: number,
	lon: number,
	zoom: number,
): { x: number; y: number } {
	const scale = TILE * 2 ** zoom;
	const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
	const sin = Math.sin((clampedLat * Math.PI) / 180);
	return {
		x: ((lon + 180) / 360) * scale,
		y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
	};
}

/**
 * The 2x2 block of OSM tiles that covers a preview centred on the point,
 * placed so the point sits exactly in the middle of the preview.
 */
export function previewTiles(
	lat: number,
	lon: number,
	{
		zoom = MAP_PREVIEW_ZOOM,
		width = MAP_PREVIEW_WIDTH,
		height = MAP_PREVIEW_HEIGHT,
	}: { zoom?: number; width?: number; height?: number } = {},
): PreviewTile[] {
	const count = 2 ** zoom;
	const point = worldPixel(lat, lon, zoom);
	const tileX = Math.floor(point.x / TILE);
	const tileY = Math.floor(point.y / TILE);
	const firstX = point.x - tileX * TILE < TILE / 2 ? tileX - 1 : tileX;
	const firstY = point.y - tileY * TILE < TILE / 2 ? tileY - 1 : tileY;
	const tiles: PreviewTile[] = [];
	for (let dy = 0; dy < 2; dy++) {
		for (let dx = 0; dx < 2; dx++) {
			const x = firstX + dx;
			const y = firstY + dy;
			if (y < 0 || y >= count) continue;
			const wrappedX = ((x % count) + count) % count;
			tiles.push({
				url: tileUrl(zoom, wrappedX, y),
				left: Math.round(x * TILE - point.x + width / 2),
				top: Math.round(y * TILE - point.y + height / 2),
			});
		}
	}
	return tiles;
}
