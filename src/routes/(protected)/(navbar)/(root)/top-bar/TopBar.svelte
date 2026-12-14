<script lang="ts">
	import CommandCenterTrigger from "#lib/components/command-center/CommandCenterTrigger.svelte";
	import QuickFiltersBar from "#lib/components/filters/QuickFiltersBar.svelte";
	import LocationChange from "#lib/components/location-chooser/LocationChange.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import GridFilters from "../GridFilters.svelte";
	import QuickFilters from "./QuickFilters.svelte";

	const ios = currentPlatform() === "ios";
	let openFilters = $state({ all: false, age: false, position: false });
</script>

{#snippet heading()}
	<div class="flex h-12 items-center justify-between px-3">
		<h1 class="text-2xl leading-tight font-semibold">
			{t("browse.nearbyHeading")}
		</h1>
		<LocationChange registerChip={false} />
	</div>
{/snippet}

<QuickFiltersBar
	heading={ios ? heading : undefined}
	contentClass={{
		"mt-0 gap-1.5 px-3 pb-2 pt-0 [&_button]:min-h-11 [&_button]:px-3": ios,
	}}
>
	{#if !ios}<LocationChange />{/if}
	<QuickFilters bind:openFilters {ios} />
	<CommandCenterTrigger />
</QuickFiltersBar>
<GridFilters bind:open={openFilters.all} />
