<script lang="ts">
	import ProgressiveBlur from "#lib/components/shared/ProgressiveBlur.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { topChrome } from "#lib/util/screen-chrome.svelte.ts";
	import { cn } from "#lib/util/utils.ts";
	import {
		QuickFilterChips,
		setQuickFilterChips,
	} from "./quick-filter-chips.svelte";

	let {
		contentClass,
		heading,
		children,
		inline = false,
	}: {
		contentClass?: import("svelte/elements").ClassValue;
		heading?: import("svelte").Snippet;
		children: import("svelte").Snippet;
		inline?: boolean;
	} = $props();

	const chips = setQuickFilterChips(new QuickFilterChips());
</script>

{#snippet toolbar()}
	{@render heading?.()}
	<div
		role="toolbar"
		aria-label={t("browse.quickFilters.a11y.toolbar")}
		data-scroll-intent="x"
		class={cn(
			"flex gap-1.5",
			{
				"inline-filter-strip min-w-0 flex-nowrap items-center overflow-x-auto overscroll-x-contain px-4 py-2":
					inline,
				"scrollbar-thin -mt-1 overflow-x-auto p-4 pt-1": !inline,
			},
			contentClass,
		)}
		{@attach chips.container}
	>
		{@render children()}
	</div>
{/snippet}

{#if inline}
	<div class="min-w-0 shrink-0 border-b border-border bg-background">
		{@render toolbar()}
	</div>
{:else}
	<ProgressiveBlur
		data-fixed-header
		class="fixed top-0 left-0 z-10 w-full px-safe"
		bgClass="bg-linear-to-b from-background to-transparent"
		contentClass="flex flex-col pt-fixed-header"
		direction="topToBottom"
		{@attach topChrome}
	>
		{@render toolbar()}
	</ProgressiveBlur>
{/if}

<style>
	.inline-filter-strip {
		scrollbar-width: none;
	}
	.inline-filter-strip::-webkit-scrollbar {
		display: none;
	}
	.inline-filter-strip > :global(button),
	.inline-filter-strip > :global(a) {
		flex: 0 0 auto;
		white-space: nowrap;
	}
</style>
