import type PhotoSwipeLightbox from "photoswipe/lightbox";

import { typesText } from "#lib/util/text-entry.ts";

const ZOOM_IN_KEYS = new Set(["+", "=", "Add"]);
const ZOOM_OUT_KEYS = new Set(["-", "_", "Subtract"]);
const ZOOM_RESET_KEYS = new Set(["0", "Digit0"]);

function unmodified(event: KeyboardEvent): boolean {
	return !event.altKey && !event.ctrlKey && !event.metaKey;
}

export function applyPhotoSwipeZoomKeys(lightbox: PhotoSwipeLightbox): void {
	lightbox.on("keydown", (event) => {
		const { originalEvent } = event;
		const { key } = originalEvent;
		const slide = lightbox.pswp?.currSlide;
		if (!slide || !unmodified(originalEvent)) return;
		if (originalEvent.defaultPrevented || typesText(originalEvent.target))
			return;

		const { initial, secondary, max } = slide.zoomLevels;
		const current = slide.currZoomLevel;
		let next: number | undefined;
		if (ZOOM_IN_KEYS.has(key))
			next = Math.min(max, Math.max(secondary, current * 1.5));
		else if (ZOOM_OUT_KEYS.has(key))
			next = Math.max(initial, current / 1.5);
		else if (ZOOM_RESET_KEYS.has(key) && !originalEvent.shiftKey)
			next = initial;
		if (next === undefined || Math.abs(next - current) < 0.01) return;

		slide.zoomTo(next, undefined, 0);
		event.preventDefault();
		originalEvent.preventDefault();
	});
}
