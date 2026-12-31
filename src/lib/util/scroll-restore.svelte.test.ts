import { flushSync, tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	restoreScrollOnce,
	type ScrollableListState,
	settleScrollTop,
} from "./scroll-restore.svelte";

class ListState implements ScrollableListState {
	loading = $state(false);
	error: Error | null = $state(null);
	scrollY = 0;
}

type ResolveTop = NonNullable<
	Parameters<typeof restoreScrollOnce>[0]["resolveTop"]
>;

function restoring({
	scrollY,
	resolveTop,
}: {
	scrollY: number;
	resolveTop: ResolveTop;
}) {
	const scroller = document.createElement("div");
	document.body.append(scroller);
	const list = new ListState();
	list.scrollY = scrollY;
	const stop = $effect.root(() => {
		restoreScrollOnce({
			container: () => scroller,
			state: list,
			resolveTop,
		});
	});
	flushSync();
	return { scroller, list, stop };
}

let stopRestoring: (() => void) | undefined;

afterEach(() => {
	stopRestoring?.();
	stopRestoring = undefined;
	document.body.replaceChildren();
});

describe("restoreScrollOnce", () => {
	it("resolves the offset after the next tick from the one saved when the list was ready", async () => {
		const resolveTop = vi.fn<ResolveTop>(() => 3000);
		const { scroller, list, stop } = restoring({
			scrollY: 1200,
			resolveTop,
		});
		stopRestoring = stop;

		expect(resolveTop).not.toHaveBeenCalled();

		list.scrollY = 50;
		await tick();

		expect(resolveTop).toHaveBeenCalledExactlyOnceWith({
			scroller,
			savedTop: 1200,
		});
		expect(scroller.scrollTop).toBe(3000);
	});

	it("scrolls to a resolved offset even when none was saved", async () => {
		const { scroller, stop } = restoring({
			scrollY: 0,
			resolveTop: () => 640,
		});
		stopRestoring = stop;

		await tick();

		expect(scroller.scrollTop).toBe(640);
	});

	it("neither resolves nor scrolls once torn down before the tick", async () => {
		const resolveTop = vi.fn<ResolveTop>(() => 3000);
		const { scroller, stop } = restoring({ scrollY: 1200, resolveTop });

		stop();
		await tick();

		expect(resolveTop).not.toHaveBeenCalled();
		expect(scroller.scrollTop).toBe(0);
	});

	it("restores once, after a reload that starts before the tick", async () => {
		const resolveTop = vi.fn<ResolveTop>(() => 3000);
		const { scroller, list, stop } = restoring({
			scrollY: 1200,
			resolveTop,
		});
		stopRestoring = stop;

		list.loading = true;
		flushSync();
		await tick();

		expect(resolveTop).not.toHaveBeenCalled();

		list.loading = false;
		flushSync();
		await tick();

		expect(resolveTop).toHaveBeenCalledOnce();
		expect(scroller.scrollTop).toBe(3000);
	});
});

/** A scroller that clamps writes to `reachable`, like one still laying out. */
function growingScroller(reachable: { value: number }) {
	const scroller = document.createElement("div");
	let top = 0;
	Object.defineProperty(scroller, "scrollTop", {
		get: () => top,
		set: (value: number) => {
			top = Math.min(value, reachable.value);
		},
	});
	document.body.append(scroller);
	return scroller;
}

describe("settleScrollTop", () => {
	it("keeps writing the offset until the list is tall enough to take it", async () => {
		const reachable = { value: 300 };
		const scroller = growingScroller(reachable);

		settleScrollTop(scroller, 1200);
		expect(scroller.scrollTop).toBe(300);

		reachable.value = 5000;
		await new Promise((resolve) => requestAnimationFrame(resolve));
		await new Promise((resolve) => requestAnimationFrame(resolve));

		expect(scroller.scrollTop).toBe(1200);
	});

	it("stops when a scroll moves the list off the restored offset", async () => {
		const reachable = { value: 300 };
		const scroller = growingScroller(reachable);
		Object.defineProperty(scroller, "clientHeight", { get: () => 400 });
		Object.defineProperty(scroller, "scrollHeight", {
			get: () => reachable.value + 400,
		});

		settleScrollTop(scroller, 1200);
		expect(scroller.scrollTop).toBe(300);
		reachable.value = 5000;
		scroller.scrollTop = 240;
		scroller.dispatchEvent(new Event("scroll"));
		await new Promise((resolve) => requestAnimationFrame(resolve));
		await new Promise((resolve) => requestAnimationFrame(resolve));

		expect(scroller.scrollTop).toBe(240);
	});

	it("stops as soon as the user touches the list", async () => {
		const reachable = { value: 300 };
		const scroller = growingScroller(reachable);

		settleScrollTop(scroller, 1200);
		scroller.dispatchEvent(new Event("touchstart"));
		reachable.value = 5000;
		await new Promise((resolve) => requestAnimationFrame(resolve));
		await new Promise((resolve) => requestAnimationFrame(resolve));

		expect(scroller.scrollTop).toBe(300);
	});

	it.each([
		["a scrollbar pointer press", () => new MouseEvent("pointerdown")],
		["Page Down", () => new KeyboardEvent("keydown", { key: "PageDown" })],
		["End", () => new KeyboardEvent("keydown", { key: "End" })],
	] as const)(
		"does not fight %s while rows are still loading",
		async (_name, event) => {
			const reachable = { value: 300 };
			const scroller = growingScroller(reachable);
			settleScrollTop(scroller, 1200);
			scroller.dispatchEvent(event());
			reachable.value = 5000;
			await new Promise((resolve) => requestAnimationFrame(resolve));
			expect(scroller.scrollTop).toBe(300);
		},
	);

	it("does not treat arrow-key editing in a child input as list scrolling", async () => {
		const reachable = { value: 300 };
		const scroller = growingScroller(reachable);
		const input = document.createElement("input");
		scroller.append(input);
		settleScrollTop(scroller, 1200);
		input.dispatchEvent(
			new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
		);
		reachable.value = 5000;
		await new Promise((resolve) => requestAnimationFrame(resolve));
		expect(scroller.scrollTop).toBe(1200);
	});

	it("gives up after its frame budget", async () => {
		const scroller = growingScroller({ value: 300 });

		settleScrollTop(scroller, 1200, { maxFrames: 2 });
		for (let i = 0; i < 4; i++)
			await new Promise((resolve) => requestAnimationFrame(resolve));

		expect(scroller.scrollTop).toBe(300);
	});
});
