import { describe, expect, it } from "vitest";

import {
	HEADER_SETTLE_MS,
	type HeaderDirection,
	nextHeaderDirection,
} from "./header-direction.ts";

const shown: HeaderDirection = { hidden: false, anchor: 0, settleUntil: 0 };

function run(
	start: HeaderDirection,
	steps: { top: number; maxTop?: number; now: number }[],
): HeaderDirection[] {
	const out: HeaderDirection[] = [];
	let state = start;
	for (const { top, maxTop = 5000, now } of steps) {
		state = nextHeaderDirection({ state, top, maxTop, now });
		out.push(state);
	}
	return out;
}

describe("Browse header direction", () => {
	it("collapses on a deliberate scroll down and expands on a scroll up", () => {
		const states = run(shown, [
			{ top: 100, now: 0 },
			{ top: 130, now: 16 },
			{ top: 400, now: 1000 },
			{ top: 370, now: 1100 },
		]);
		expect(states.map((s) => s.hidden)).toEqual([true, true, true, false]);
	});

	it("ignores layout movement while the header transition settles", () => {
		const hidden = run(shown, [{ top: 300, now: 0 }]).at(-1)!;
		expect(hidden.hidden).toBe(true);
		// The scroller grows as the header collapses; WebKit nudges scrollTop.
		const [during] = run(hidden, [
			{ top: 250, now: HEADER_SETTLE_MS - 10 },
		]);
		expect(during!.hidden).toBe(true);
	});

	it("does not loop at the end of the list when collapsing shrinks the range", () => {
		let state = run(shown, [{ top: 1000, maxTop: 1000, now: 0 }]).at(-1)!;
		expect(state.hidden).toBe(true);
		// After settling, the range shrinks by the header height and WebKit
		// clamps scrollTop down by 68px.
		const toggles: boolean[] = [];
		for (let i = 1; i <= 10; i++) {
			const maxTop = 932;
			state = nextHeaderDirection({
				state,
				top: maxTop,
				maxTop,
				now: HEADER_SETTLE_MS + i * 50,
			});
			toggles.push(state.hidden);
		}
		expect(toggles.every(Boolean)).toBe(true);
	});

	it("always shows the header back at the top", () => {
		const hidden = run(shown, [{ top: 300, now: 0 }]).at(-1)!;
		const [top] = run(hidden, [{ top: 0, now: 10 }]);
		expect(top!.hidden).toBe(false);
	});

	it("keeps the header while it holds keyboard focus", () => {
		const next = nextHeaderDirection({
			state: shown,
			top: 300,
			maxTop: 5000,
			now: 0,
			headerFocused: true,
		});
		expect(next.hidden).toBe(false);
	});
});
