import { untrack } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import type { Attachment } from "svelte/attachments";

type Edge = "top" | "bottom";

function contentClearance({
	edge,
	element,
}: {
	edge: Edge;
	element: HTMLElement;
}): number {
	const box = element.getBoundingClientRect();
	const style = getComputedStyle(element);
	const bottomTab =
		edge === "bottom" && element.matches('[data-slot="navbar"]')
			? element.querySelector<HTMLElement>("[data-dock-tab]")
			: null;
	return edge === "top"
		? box.bottom - parseFloat(style.paddingBottom)
		: window.innerHeight -
				(bottomTab?.getBoundingClientRect().top ??
					box.top + parseFloat(style.paddingTop));
}

function edgeChrome(edge: Edge) {
	const clearances = new SvelteMap<HTMLElement, number>();

	const measure = (element: HTMLElement) => {
		const offScreen =
			element.inert ||
			element.closest("[data-leaving], [data-covered]") !== null ||
			element.getClientRects().length === 0 ||
			getComputedStyle(element).visibility === "hidden";
		clearances.set(
			element,
			offScreen ? 0 : contentClearance({ edge, element }),
		);
	};

	const attach: Attachment<HTMLElement> = (element) => {
		const remeasure = () => measure(element);
		// Every scroll in the app reaches a sticky bar's capture listener, often
		// several per frame (nested lists, momentum). Measuring on each one read
		// layout and woke the clearance readers far more often than anything
		// can paint, so scrolling coalesces to one measure per frame.
		let scrollFrame = 0;
		const remeasureOnScroll = () => {
			if (scrollFrame) return;
			scrollFrame = requestAnimationFrame(() => {
				scrollFrame = 0;
				measure(element);
			});
		};
		clearances.set(element, 0);
		element.dataset.screenChrome = edge;
		const movesWithItsScroller =
			getComputedStyle(element).position === "sticky";
		const observer = new ResizeObserver(remeasure);
		observer.observe(element);
		window.addEventListener("resize", remeasure);
		element.addEventListener("introend", remeasure);
		element.addEventListener("outrostart", remeasure);
		if (movesWithItsScroller)
			window.addEventListener("scroll", remeasureOnScroll, {
				capture: true,
				passive: true,
			});
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", remeasure);
			element.removeEventListener("introend", remeasure);
			element.removeEventListener("outrostart", remeasure);
			window.removeEventListener("scroll", remeasureOnScroll, {
				capture: true,
			});
			cancelAnimationFrame(scrollFrame);
			clearances.delete(element);
			delete element.dataset.screenChrome;
		};
	};

	return {
		attach,
		clearance: () => Math.max(0, ...clearances.values()),
		blurBarClearance: () =>
			Math.max(
				0,
				...[...clearances]
					.filter(([element]) => element.classList.contains("pblur"))
					.map(([, clearance]) => clearance),
			),
		remeasure: () => {
			for (const element of clearances.keys()) measure(element);
		},
	};
}

const top = edgeChrome("top");
const bottom = edgeChrome("bottom");

export const topChrome = top.attach;
export const bottomChrome = bottom.attach;
export const topChromeClearance = top.clearance;
export const bottomChromeClearance = bottom.clearance;
export const topBlurBarClearance = top.blurBarClearance;
export const bottomBlurBarClearance = bottom.blurBarClearance;

export function remeasureScreenChrome(): void {
	top.remeasure();
	bottom.remeasure();
}

const covers = new SvelteSet<symbol>();

export function coverScreenChrome(): void {
	$effect(() => {
		const cover = Symbol("screen chrome cover");
		untrack(() => covers.add(cover));
		return () => {
			covers.delete(cover);
		};
	});
}

export function screenChromeCovered(): boolean {
	return covers.size > 0;
}
