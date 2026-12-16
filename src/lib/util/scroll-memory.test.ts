import { afterEach, describe, expect, it } from "vitest";

import {
	forgetScroll,
	rememberedScrollTop,
	scrollMemory,
} from "./scroll-memory";

function scroller(): HTMLElement {
	const el = document.createElement("div");
	document.body.append(el);
	return el;
}

afterEach(() => {
	forgetScroll();
	document.body.replaceChildren();
});

describe("scrollMemory", () => {
	it("returns a screen to the offset it was left at after it remounts", () => {
		const first = scroller();
		const detach = scrollMemory("/settings")(first) as () => void;
		first.scrollTop = 420;
		first.dispatchEvent(new Event("scroll"));
		detach();
		first.remove();

		const second = scroller();
		const detachAgain = scrollMemory("/settings")(second) as () => void;
		expect(second.scrollTop).toBe(420);
		detachAgain();
	});

	it("keeps each screen's offset separate", () => {
		const you = scroller();
		const other = scroller();
		const a = scrollMemory("/settings")(you) as () => void;
		const b = scrollMemory("/settings/app")(other) as () => void;
		you.scrollTop = 300;
		other.scrollTop = 40;
		a();
		b();
		expect(rememberedScrollTop("/settings")).toBe(300);
		expect(rememberedScrollTop("/settings/app")).toBe(40);
	});

	it("starts a screen with no memory at the top", () => {
		const el = scroller();
		const detach = scrollMemory("/never")(el) as () => void;
		expect(el.scrollTop).toBe(0);
		detach();
	});
});
