import { afterEach, describe, expect, it } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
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

	it("keeps the saved offset if a screen unmounts before its content can restore it", () => {
		const original = scroller();
		const detach = scrollMemory("/settings")(original) as () => void;
		original.scrollTop = 420;
		detach();

		const stillLoading = scroller();
		let top = 0;
		Object.defineProperty(stillLoading, "scrollTop", {
			get: () => top,
			set: (value: number) => {
				top = Math.min(value, 80);
			},
		});
		const interrupt = scrollMemory("/settings")(stillLoading) as () => void;
		expect(top).toBe(80);
		interrupt();

		const loaded = scroller();
		const cleanup = scrollMemory("/settings")(loaded) as () => void;
		try {
			expect(loaded.scrollTop).toBe(420);
		} finally {
			cleanup();
		}
	});

	it("does not let a screen from the previous account restore its scroll after reset", () => {
		const old = scroller();
		const detach = scrollMemory("/settings")(old) as () => void;
		old.scrollTop = 420;
		old.dispatchEvent(new Event("scroll"));
		clearAccountCaches();
		expect(rememberedScrollTop("/settings")).toBe(0);

		old.scrollTop = 380;
		old.dispatchEvent(new Event("scroll"));
		detach();
		expect(rememberedScrollTop("/settings")).toBe(0);
	});

	it("starts a screen with no memory at the top", () => {
		const el = scroller();
		const detach = scrollMemory("/never")(el) as () => void;
		expect(el.scrollTop).toBe(0);
		detach();
	});
});
