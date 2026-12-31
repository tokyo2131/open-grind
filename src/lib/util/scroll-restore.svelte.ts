import { tick } from "svelte";

export type ScrollableListState = {
	loading: boolean;
	error: Error | null;
	scrollY: number;
};

const MAX_SETTLE_FRAMES = 30;
const SCROLL_KEYS = new Set([
	"ArrowDown",
	"ArrowUp",
	"PageDown",
	"PageUp",
	"Home",
	"End",
	" ",
]);

/**
 * Writes `top` and, while the scroller is still too short to accept it (rows
 * and images still laying out after a return from a profile), writes it again
 * on the next frames until it lands. Stops on pointer, wheel or keyboard scrolling intent, so it never fights
 * a deliberate scroll. Returns a cancel.
 */
export function settleScrollTop(
	scroller: HTMLElement,
	top: number,
	{ maxFrames = MAX_SETTLE_FRAMES }: { maxFrames?: number } = {},
): () => void {
	let frame = 0;
	let handle: number | undefined;
	let stopped = false;
	const stop = () => {
		stopped = true;
		if (handle !== undefined) cancelAnimationFrame(handle);
		handle = undefined;
		scroller.removeEventListener("pointerdown", stop);
		scroller.removeEventListener("keydown", stopOnScrollKey, true);
		scroller.removeEventListener("touchstart", stop);
		scroller.removeEventListener("wheel", stop);
		scroller.removeEventListener("scroll", stopIfMovedAway);
	};
	function stopOnScrollKey(event: KeyboardEvent) {
		if (!SCROLL_KEYS.has(event.key)) return;
		if (event.target instanceof Element) {
			const control = event.target.closest(
				"input, textarea, select, [contenteditable]:not([contenteditable=false])",
			);
			if (control) return;
		}
		stop();
	}
	const attempt = () => {
		handle = undefined;
		if (stopped) return;
		scroller.scrollTop = top;
		if (Math.abs(scroller.scrollTop - top) < 1 || ++frame >= maxFrames) {
			stop();
			return;
		}
		handle = requestAnimationFrame(attempt);
	};
	const stopIfMovedAway = () => {
		const maxTop = scroller.scrollHeight - scroller.clientHeight;
		if (maxTop + 1 >= top && Math.abs(scroller.scrollTop - top) >= 1)
			stop();
	};
	scroller.addEventListener("pointerdown", stop, { passive: true });
	scroller.addEventListener("keydown", stopOnScrollKey, true);
	scroller.addEventListener("touchstart", stop, { passive: true });
	scroller.addEventListener("wheel", stop, { passive: true });
	scroller.addEventListener("scroll", stopIfMovedAway, { passive: true });
	const cancel = () => {
		stop();
		scroller.removeEventListener("scroll", stopIfMovedAway);
	};
	attempt();
	return cancel;
}

export function restoreScrollOnce({
	container,
	state,
	resolveTop,
}: {
	container: () => HTMLElement | null;
	state: ScrollableListState;
	resolveTop?: (restore: {
		scroller: HTMLElement;
		savedTop: number;
	}) => number;
}): void {
	let restored = false;
	$effect(() => {
		const el = container();
		if (restored || !el || state.loading || state.error !== null) return;
		restored = true;
		const savedTop = state.scrollY;
		let pending = true;
		let cancelSettle: (() => void) | undefined;
		void tick().then(() => {
			if (!pending) return;
			pending = false;
			const top = resolveTop?.({ scroller: el, savedTop }) ?? savedTop;
			if (top > 0) cancelSettle = settleScrollTop(el, top);
		});
		return () => {
			if (pending) restored = false;
			pending = false;
			cancelSettle?.();
		};
	});
}
