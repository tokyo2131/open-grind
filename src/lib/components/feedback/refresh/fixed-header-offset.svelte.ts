import { tick } from "svelte";

function nearestFixedHeader(origin: Element): HTMLElement | undefined {
	for (let scope: Element | null = origin; scope; scope = scope.parentElement) {
		const header = [...scope.querySelectorAll<HTMLElement>("[data-fixed-header]")].find(
			(candidate) =>
				!candidate.closest("[data-covered], [data-leaving], [hidden]") &&
				candidate.getClientRects().length > 0 &&
				getComputedStyle(candidate).visibility !== "hidden",
		);
		if (header) return header;
	}
	return undefined;
}

export function fixedHeaderOffset({
	container,
	enabled,
}: {
	container: () => HTMLElement | null | undefined;
	enabled: () => boolean;
}): { readonly px: number } {
	let px = $state(0);

	$effect(() => {
		const candidate = container();
		if (!enabled() || !candidate) {
			px = 0;
			return;
		}
		const el: HTMLElement = candidate;

		let stopped = false;
		let header: HTMLElement | undefined;
		let origin: Element | null = null;
		const observer = typeof ResizeObserver === "undefined"
			? undefined
			: new ResizeObserver(measure);

		function measure() {
			if (stopped) return;
			const nextOrigin = el.offsetParent ?? el.parentElement;
			const nextHeader = nextOrigin ? nearestFixedHeader(nextOrigin) : undefined;
			if (nextOrigin !== origin || nextHeader !== header) {
				observer?.disconnect();
				origin = nextOrigin;
				header = nextHeader;
				if (origin) observer?.observe(origin);
				if (header) observer?.observe(header);
				observer?.observe(el);
			}
			const originTop = origin?.getBoundingClientRect().top ?? 0;
			const listTop = el.getBoundingClientRect().top - originTop;
			const reservedTop = parseFloat(getComputedStyle(el).scrollPaddingTop) || 0;
			const headerBottom = header ? header.getBoundingClientRect().bottom - originTop : 0;
			// A refresh row begins after both the actual header and reserved list
			// padding. Hidden or in-flow headers must not shift another pane.
			px = Math.max(0, listTop + reservedTop, headerBottom);
		}

		void tick().then(measure);
		window.addEventListener("resize", measure);
		return () => {
			stopped = true;
			observer?.disconnect();
			window.removeEventListener("resize", measure);
		};
	});

	return {
		get px() {
			return px;
		},
	};
}
