import { type GridMetrics, gridWindow, type GridWindow } from "./grid-window";
import { nearestScrollableAncestor } from "./scroll";

export const OVERSCAN_PX = 600;

export const NO_METRICS: GridMetrics = Object.freeze({
	columns: 0,
	cellPx: 0,
	gapPx: 0,
});

export function virtualWindow({
	element,
	count,
	measure,
	initialMetrics = NO_METRICS,
}: {
	element: () => HTMLElement | null;
	count: () => number;
	measure: (element: HTMLElement) => GridMetrics;
	initialMetrics?: GridMetrics;
}): GridWindow {
	let columns = $state(initialMetrics.columns);
	let cellPx = $state(initialMetrics.cellPx);
	let gapPx = $state(initialMetrics.gapPx);
	let offsetPx = $state(0);
	let viewportPx = $state(0);
	let sampledScrollTop = 0;
	let scrollerNode: HTMLElement | null = null;

	$effect(() => {
		const node = element();
		const scroller = node && nearestScrollableAncestor(node);
		if (!node || !scroller) {
			columns = 0;
			cellPx = 0;
			gapPx = 0;
			return;
		}

		const sample = () => {
			const view = scroller.getBoundingClientRect();
			offsetPx = view.top - node.getBoundingClientRect().top;
			viewportPx = view.height;
			if (scroller instanceof HTMLElement) {
				sampledScrollTop = scroller.scrollTop;
				scrollerNode = scroller;
			}
		};
		const remeasure = () => {
			const metrics = measure(node);
			columns = metrics.columns;
			cellPx = metrics.cellPx;
			gapPx = metrics.gapPx;
			sample();
		};

		remeasure();

		const resize = new ResizeObserver(remeasure);
		resize.observe(scroller);
		scroller.addEventListener("scroll", sample, { passive: true });

		return () => {
			resize.disconnect();
			scroller.removeEventListener("scroll", sample);
		};
	});

	const view = $derived(
		gridWindow({
			count: count(),
			metrics: { columns, cellPx, gapPx },
			offsetPx,
			viewportPx,
			overscanPx: OVERSCAN_PX,
		}),
	);
	// WebKit moves scrollTop when the window swaps off-screen rows for
	// padding. Put back the offset the window was measured at, unless the
	// user has already scrolled somewhere else.
	$effect(() => {
		void view.paddingTopPx;
		void view.paddingBottomPx;
		const scroller = scrollerNode;
		if (!scroller) return;
		// A location or filter change starts the grid over at the top. That
		// reset is not the WebKit catch-up this restore is for.
		if (scroller.scrollTop <= 1) {
			sampledScrollTop = scroller.scrollTop;
			return;
		}
		if (Math.abs(scroller.scrollTop - sampledScrollTop) > 1)
			scroller.scrollTop = sampledScrollTop;
	});
	return perFieldWindow(() => view);
}

export function perFieldWindow(view: () => GridWindow): GridWindow {
	const startIndex = $derived(view().startIndex);
	const endIndex = $derived(view().endIndex);
	const paddingTopPx = $derived(view().paddingTopPx);
	const paddingBottomPx = $derived(view().paddingBottomPx);
	const hasRowsAbove = $derived(view().hasRowsAbove);
	const hasRowsBelow = $derived(view().hasRowsBelow);

	return {
		get startIndex() {
			return startIndex;
		},
		get endIndex() {
			return endIndex;
		},
		get paddingTopPx() {
			return paddingTopPx;
		},
		get paddingBottomPx() {
			return paddingBottomPx;
		},
		get hasRowsAbove() {
			return hasRowsAbove;
		},
		get hasRowsBelow() {
			return hasRowsBelow;
		},
	};
}
