<script lang="ts">
	import { textScaleTierNow } from "#lib/platform/text-scale-tier.svelte.ts";

	let { children = $bindable() }: { children?: import("svelte").Snippet } =
		$props();

	// §19 adaptive filter controls: at the accessibility text sizes a filter
	// row wraps, so its value moves under the label instead of being cut off.
	const layout = $derived(
		textScaleTierNow() === "accessibility" ? "stacked" : "inline",
	);
</script>

<div
	data-slot="filter-field"
	data-layout={layout}
	class={[
		"flex w-full items-center gap-3",
		{ "flex-wrap gap-y-1": layout === "stacked" },
	]}
>
	{@render children?.()}
</div>
