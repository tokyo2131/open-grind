<script lang="ts">
	import { Label } from "#lib/components/ui/label/index.ts";
	import { Switch } from "#lib/components/ui/switch/index.ts";
	import { textScaleTierNow } from "#lib/platform/text-scale-tier.svelte.ts";
	import FilterField from "./FilterField.svelte";

	let {
		id,
		checked = $bindable(),
		children,
		endAdornment,
	}: {
		id: string;
		checked: boolean;
		children?: import("svelte").Snippet;
		endAdornment?: import("svelte").Snippet;
	} = $props();

	const uid = $props.id();
	const stacked = $derived(textScaleTierNow() === "accessibility");
</script>

<FilterField>
	<div class="min-w-0 flex-1">
		<Label for="filters-{id}-{uid}" class="min-h-5 leading-snug"
			>{@render children?.()}</Label
		>
		{#if endAdornment}
			<span
				data-slot="filter-end-adornment"
				class={[
					"block min-w-0 text-sm text-muted-foreground",
					{
						"break-words whitespace-normal": stacked,
						truncate: !stacked,
					},
				]}
			>
				{@render endAdornment()}
			</span>
		{/if}
	</div>
	<Switch id="filters-{id}-{uid}" bind:checked />
</FilterField>
