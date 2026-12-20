<script lang="ts">
	import type { Snippet } from "svelte";

	import { glidingToTop, TOP_SLOP_PX } from "#lib/util/scroll.ts";

	let {
		scroller,
		pinned = false,
		children,
	}: {
		scroller: HTMLElement | null;
		pinned?: boolean;
		children: Snippet;
	} = $props();

	let header = $state<HTMLElement>();
	let collapsed = $state(false);

	// Folding the header away grows the list's viewport by the header's height.
	// A short list would be clamped back to its top, which unfolds the header
	// again and loops forever, so while folded the list gets that height back
	// as extra scroll room (see min-h-overscrollable).
	$effect(() => {
		const element = scroller;
		const content = header?.firstElementChild;
		if (!element || !collapsed || !(content instanceof HTMLElement)) return;
		element.style.setProperty(
			"--collapsed-header-height",
			`${content.scrollHeight}px`,
		);
		return () => element.style.removeProperty("--collapsed-header-height");
	});

	$effect(() => {
		const element = scroller;
		if (!element || pinned) {
			return;
		}
		let anchor = Math.max(0, element.scrollTop);
		// A sheet or covered tab can return the list to the top while its
		// scroll listener is paused. Restore the controls without a gesture.
		if (anchor <= TOP_SLOP_PX) collapsed = false;
		let previousMax = element.scrollHeight - element.clientHeight;
		let touchOrigin: {
			id: number;
			x: number;
			y: number;
			top: number;
		} | null = null;
		function focusedControl() {
			const active = document.activeElement;
			return active instanceof HTMLElement &&
				header?.contains(active) &&
				active.matches(
					"input, textarea, [contenteditable=true], :focus-visible",
				)
				? active
				: null;
		}
		function touchStart(event: TouchEvent) {
			const touch = event.touches.length === 1 ? event.touches[0] : null;
			touchOrigin =
				touch && element
					? {
							id: touch.identifier,
							x: touch.clientX,
							y: touch.clientY,
							top: element.scrollTop,
						}
					: null;
		}
		function touchMove(event: TouchEvent) {
			const touch = event.touches.length === 1 ? event.touches[0] : null;
			if (!touchOrigin || !touch || touch.identifier !== touchOrigin.id)
				return;
			const up = touchOrigin.y - touch.clientY;
			const across = Math.abs(touchOrigin.x - touch.clientX);
			if (up < 12 || up <= across) return;
			const active = focusedControl();
			if (active) {
				// Swiping the list is an explicit request to leave focused header
				// controls, including a search field left focused after keyboard dismissal.
				anchor = Math.max(0, touchOrigin.top);
				active.blur();
			}
			touchOrigin = null;
		}
		function scroll() {
			if (!element) return;
			const max = Math.max(
				0,
				element.scrollHeight - element.clientHeight,
			);
			const top = Math.max(0, Math.min(element.scrollTop, max));
			// A collapsing header enlarges the viewport. If the browser clamps
			// the list to its new end, that's not an upward scroll gesture.
			const clampedByResize =
				collapsed && max < previousMax && top >= max;
			previousMax = max;
			if (clampedByResize && top > TOP_SLOP_PX) {
				anchor = top;
				return;
			}
			if (top <= TOP_SLOP_PX) {
				collapsed = false;
				anchor = top;
				return;
			}
			if (glidingToTop(element) || focusedControl()) {
				anchor = top;
				return;
			}
			const threshold = 20;
			if (collapsed) {
				anchor = Math.max(anchor, top);
				if (anchor - top < threshold) return;
			} else {
				anchor = Math.min(anchor, top);
				if (top - anchor < threshold) return;
			}
			collapsed = !collapsed;
			anchor = top;
		}
		element.addEventListener("scroll", scroll, { passive: true });
		element.addEventListener("touchstart", touchStart, {
			passive: true,
			capture: true,
		});
		element.addEventListener("touchmove", touchMove, {
			passive: true,
			capture: true,
		});
		return () => {
			element.removeEventListener("scroll", scroll);
			element.removeEventListener("touchstart", touchStart, true);
			element.removeEventListener("touchmove", touchMove, true);
		};
	});
</script>

<div
	bind:this={header}
	class={{ collapsed }}
	inert={collapsed}
	data-slot="collapsing-feed-header"
>
	<div class="min-h-0 min-w-0 overflow-clip">
		{@render children()}
	</div>
</div>

<style>
	div[data-slot="collapsing-feed-header"] {
		display: grid;
		flex: none;
		min-width: 0;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: 1fr;
		transition: grid-template-rows 220ms ease-out;
	}

	div[data-slot="collapsing-feed-header"].collapsed {
		grid-template-rows: 0fr;
	}

	@media (prefers-reduced-motion: reduce) {
		div[data-slot="collapsing-feed-header"] {
			transition: none;
		}
	}
</style>
