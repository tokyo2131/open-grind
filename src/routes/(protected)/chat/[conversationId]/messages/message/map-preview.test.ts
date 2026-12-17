import { describe, expect, it } from "vitest";

import {
	MAP_PREVIEW_HEIGHT,
	MAP_PREVIEW_WIDTH,
	previewTiles,
	worldPixel,
} from "./map-preview";

describe("previewTiles", () => {
	it("places the point at the centre of the preview", () => {
		const lat = 51.507456;
		const lon = -0.127812;
		const tiles = previewTiles(lat, lon);
		expect(tiles).toHaveLength(4);
		const point = worldPixel(lat, lon, 15);
		for (const tile of tiles) {
			const [, x, y] = /\/15\/(\d+)\/(\d+)\.png$/.exec(tile.url)!.map(Number);
			// tile corner in world px minus the point's world px, shifted to centre
			expect(tile.left).toBe(
				Math.round(x! * 256 - point.x + MAP_PREVIEW_WIDTH / 2),
			);
			expect(tile.top).toBe(
				Math.round(y! * 256 - point.y + MAP_PREVIEW_HEIGHT / 2),
			);
		}
	});

	it("covers the whole preview with the 2x2 block", () => {
		const tiles = previewTiles(35.6762, 139.6503);
		const left = Math.min(...tiles.map((t) => t.left));
		const top = Math.min(...tiles.map((t) => t.top));
		expect(left).toBeLessThanOrEqual(0);
		expect(top).toBeLessThanOrEqual(0);
		expect(left + 512).toBeGreaterThanOrEqual(MAP_PREVIEW_WIDTH);
		expect(top + 512).toBeGreaterThanOrEqual(MAP_PREVIEW_HEIGHT);
	});

	it("wraps tiles across the antimeridian", () => {
		const tiles = previewTiles(0, -179.9999);
		expect(tiles.some((t) => t.url.includes(`/15/${2 ** 15 - 1}/`))).toBe(true);
		expect(tiles.every((t) => !t.url.includes("/-1/"))).toBe(true);
	});
});
