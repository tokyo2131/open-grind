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

	$effect(() => {
		const element = scroller;
		if (!element || pinned) {
			collapsed = false;
			return;
		}
		let anchor = Math.max(0, element.scrollTop);
		let previousMax = element.scrollHeight - element.clientHeight;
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
			if (
				glidingToTop(element) ||
				(header?.contains(document.activeElement) &&
					document.activeElement?.matches(
						"input, textarea, [contenteditable=true], :focus-visible",
					))
			) {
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
		return () => element.removeEventListener("scroll", scroll);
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
