<script lang="ts">
	import CommandCenterTrigger from "#lib/components/command-center/CommandCenterTrigger.svelte";
	import QuickFiltersBar from "#lib/components/filters/QuickFiltersBar.svelte";
	import LocationChange from "#lib/components/location-chooser/LocationChange.svelte";
	import GridFilters from "../GridFilters.svelte";
	import QuickFilters from "./QuickFilters.svelte";

	let openFilters = $state({ all: false, age: false, position: false });
</script>

<QuickFiltersBar>
	<LocationChange class="liquid-filter-chip browse-location-button" />
	<QuickFilters bind:openFilters />
	<CommandCenterTrigger />
</QuickFiltersBar>
<GridFilters bind:open={openFilters.all} />

<style>
	/* Keep the location shortcut visible while the other filters scroll. */
	:global(.liquid-filter-rail > div:has(.browse-location-button)) {
		position: sticky;
		inset-inline-start: 0;
		z-index: 5;
		border-radius: 11px;
		background: var(--background);
	}

	:global(.liquid-filter-rail .browse-location-button) {
		width: 44px;
		min-width: 44px;
		min-height: 36px;
		color: var(--primary) !important;
	}

	:global(.liquid-filter-rail .browse-location-button[aria-expanded="true"]) {
		color: var(--primary-foreground) !important;
	}
</style>
