<script lang="ts">
	import type { HTMLAttributes } from "svelte/elements";

	import { observeIntersection } from "#lib/util/observe-intersection.ts";

	let {
		onVisible,
		...rest
	}: { onVisible?: () => void } & HTMLAttributes<HTMLDivElement> = $props();
</script>

<div
	data-slot="skeleton"
	class="aspect-square bg-muted motion-safe:animate-pulse"
	use:observeIntersection={{ handle: onVisible, rootMargin: "200px" }}
	{...rest}
></div>
