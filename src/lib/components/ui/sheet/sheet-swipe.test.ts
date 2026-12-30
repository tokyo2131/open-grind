// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";

import { attachBottomSheetSwipe } from "./sheet-swipe";

function pointer(type: string, clientY: number) {
	const event = new MouseEvent(type, { bubbles: true, button: 0, clientY });
	return event;
}

function swipe(
	node: HTMLElement,
	fromY: number,
	toY: number,
	target?: Element,
) {
	const origin = target ?? node;
	origin.dispatchEvent(pointer("pointerdown", fromY));
	origin.dispatchEvent(pointer("pointerup", toY));
}

describe("bottom sheet swipe dismiss", () => {
	it("closes after a downward swipe from the grabber", () => {
		const sheet = document.createElement("div");
		const grabber = document.createElement("div");
		grabber.dataset.slot = "sheet-grabber";
		sheet.append(grabber);
		document.body.append(sheet);
		const dismiss = vi.fn();
		const stop = attachBottomSheetSwipe(sheet, dismiss);

		swipe(sheet, 40, 140, grabber);

		expect(dismiss).toHaveBeenCalledOnce();
		stop();
		sheet.remove();
	});

	it("keeps the sheet open for a short drag or an upward swipe", () => {
		const sheet = document.createElement("div");
		document.body.append(sheet);
		const dismiss = vi.fn();
		const stop = attachBottomSheetSwipe(sheet, dismiss);

		swipe(sheet, 80, 120);
		swipe(sheet, 160, 40);

		expect(dismiss).not.toHaveBeenCalled();
		stop();
		sheet.remove();
	});

	it("does not dismiss while a nested scroller is away from the top", () => {
		const sheet = document.createElement("div");
		const scroller = document.createElement("div");
		Object.defineProperty(scroller, "scrollHeight", { value: 400 });
		Object.defineProperty(scroller, "clientHeight", { value: 200 });
		scroller.style.overflowY = "auto";
		scroller.scrollTop = 40;
		sheet.append(scroller);
		document.body.append(sheet);
		const dismiss = vi.fn();
		const stop = attachBottomSheetSwipe(sheet, dismiss);

		swipe(sheet, 40, 160, scroller);

		expect(dismiss).not.toHaveBeenCalled();
		stop();
		sheet.remove();
	});
});
