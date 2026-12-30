// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import type PhotoSwipeLightbox from "photoswipe/lightbox";

import { applyPhotoSwipeZoomKeys } from "./zoom-keys";

type KeydownListener = (event: {
	originalEvent: KeyboardEvent;
	preventDefault: () => void;
}) => void;

function zoomLightbox({
	current = 1,
	initial = 1,
	secondary = 2,
	max = 4,
} = {}) {
	const slide = {
		currZoomLevel: current,
		zoomLevels: { initial, secondary, max },
		zoomTo: vi.fn((level: number) => {
			slide.currZoomLevel = level;
		}),
	};
	let listener: KeydownListener = () => {};
	applyPhotoSwipeZoomKeys({
		pswp: { currSlide: slide },
		on: (_name: string, added: KeydownListener) => (listener = added),
	} as unknown as PhotoSwipeLightbox);
	return {
		slide,
		press(key: string, init: KeyboardEventInit & { on?: Element } = {}) {
			const { on = document.body, ...modifiers } = init;
			const originalEvent = new KeyboardEvent("keydown", {
				key,
				bubbles: true,
				cancelable: true,
				...modifiers,
			});
			on.dispatchEvent(originalEvent);
			const keepsPhoto = vi.fn();
			listener({ originalEvent, preventDefault: keepsPhoto });
			return keepsPhoto.mock.calls.length > 0;
		},
	};
}

describe("keyboard zoom in the media viewer", () => {
	it("zooms in, zooms out, and resets to the fitted size", () => {
		const lightbox = zoomLightbox();

		expect(lightbox.press("+")).toBe(true);
		expect(lightbox.slide.currZoomLevel).toBe(2);
		expect(lightbox.press("=")).toBe(true);
		expect(lightbox.slide.currZoomLevel).toBe(3);
		expect(lightbox.press("-")).toBe(true);
		expect(lightbox.slide.currZoomLevel).toBe(2);
		expect(lightbox.press("0")).toBe(true);
		expect(lightbox.slide.currZoomLevel).toBe(1);
	});

	it("stops at the fitted size and the maximum zoom", () => {
		const fitted = zoomLightbox();
		expect(fitted.press("-")).toBe(false);
		expect(fitted.slide.zoomTo).not.toHaveBeenCalled();

		const maxed = zoomLightbox({ current: 4 });
		expect(maxed.press("+")).toBe(false);
		expect(maxed.slide.currZoomLevel).toBe(4);
	});

	it("leaves modified keys and the reply field alone", () => {
		const lightbox = zoomLightbox();
		const reply = document.createElement("textarea");
		document.body.append(reply);

		expect(lightbox.press("+", { metaKey: true })).toBe(false);
		expect(lightbox.press("+", { on: reply })).toBe(false);
		expect(lightbox.press("ArrowUp")).toBe(false);
		expect(lightbox.slide.currZoomLevel).toBe(1);
	});
});
