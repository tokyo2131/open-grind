// @vitest-environment jsdom
import { flushSync, tick } from "svelte";
import { afterEach, describe, expect, it } from "vitest";

import { fixedHeaderOffset } from "./fixed-header-offset.svelte";

function rect(top: number, bottom: number): DOMRect {
	return { top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) };
}

function setup() {
	const pane = document.createElement("div");
	const header = document.createElement("header");
	header.dataset.fixedHeader = "";
	const list = document.createElement("div");
	pane.append(header, list);
	document.body.append(pane);
	const headerBox = { bottom: 120 };
	pane.getBoundingClientRect = () => rect(0, 800);
	list.getBoundingClientRect = () => rect(0, 800);
	header.getBoundingClientRect = () => rect(headerBox.bottom - 120, headerBox.bottom);
	header.getClientRects = () => [rect(0, 120)] as unknown as DOMRectList;
	let offset: { readonly px: number } = { px: -1 };
	const stop = $effect.root(() => {
		offset = fixedHeaderOffset({ container: () => list, enabled: () => true });
	});
	flushSync();
	return { header, list, headerBox, stop, offset: () => offset.px };
}

let stop: (() => void) | undefined;
afterEach(() => {
	stop?.();
	stop = undefined;
	document.body.replaceChildren();
});

describe("fixedHeaderOffset", () => {
	it("places the pull indicator under the fixed header", async () => {
		const view = setup();
		stop = view.stop;
		await tick();
		expect(view.offset()).toBe(120);
	});

	it("follows a collapsing header once its slide finishes", async () => {
		const view = setup();
		stop = view.stop;
		await tick();

		view.headerBox.bottom = 0;
		view.header.dispatchEvent(new Event("transitionend"));
		expect(view.offset()).toBe(0);

		view.headerBox.bottom = 120;
		view.header.dispatchEvent(new Event("transitionend"));
		expect(view.offset()).toBe(120);
	});

	it("re-measures when a pull begins", async () => {
		const view = setup();
		stop = view.stop;
		await tick();

		view.headerBox.bottom = 60;
		view.list.dispatchEvent(new Event("touchstart"));
		expect(view.offset()).toBe(60);
	});
});
