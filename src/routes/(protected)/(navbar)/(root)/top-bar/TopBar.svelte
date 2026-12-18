<script lang="ts">
	import MagnifyingGlassIcon from "phosphor-svelte/lib/MagnifyingGlassIcon";
	import SlidersHorizontalIcon from "phosphor-svelte/lib/SlidersHorizontalIcon";

	import { preferencesSnapshot } from "#lib/app-data/preferences.svelte.ts";
	import { commandCenterState } from "#lib/components/command-center/command-center-state.svelte.ts";
	import CommandCenterTrigger from "#lib/components/command-center/CommandCenterTrigger.svelte";
	import QuickFiltersBar from "#lib/components/filters/QuickFiltersBar.svelte";
	import LocationChange from "#lib/components/location-chooser/LocationChange.svelte";
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { topChrome } from "#lib/util/screen-chrome.svelte.ts";
	import GridFilters from "../GridFilters.svelte";
	import QuickFilters from "./QuickFilters.svelte";

	const ios = currentPlatform() === "ios";
	let openFilters = $state({ all: false, age: false, position: false });
</script>

{#if ios}
	<div class="min-w-0 bg-background pt-2 px-safe-4 pb-3" {@attach topChrome}>
		<div class="mb-2 flex min-h-11 min-w-0 items-center gap-2">
			<LocationChange registerChip={false} showLabel allowExplore />
			<Button
				variant="outline"
				size="icon-lg"
				class="size-11 shrink-0 rounded-lg bg-card"
				aria-label={t("browse.quickFilters.a11y.allFilters")}
				aria-haspopup="dialog"
				aria-expanded={openFilters.all}
				onclick={() => (openFilters.all = true)}
			>
				<SlidersHorizontalIcon class="size-5!" aria-hidden="true" />
			</Button>
			<Button
				variant="outline"
				size="icon-lg"
				class="size-11 shrink-0 rounded-lg bg-card"
				aria-label={t("common.commandDialog.a11y.title")}
				onclick={() => (commandCenterState.open = true)}
			>
				<MagnifyingGlassIcon class="size-5!" aria-hidden="true" />
			</Button>
		</div>
		<h1 class="text-ios-large-title leading-tight font-bold tracking-tight">
			{preferencesSnapshot().exploreGeohash
				? t("browse.explore.heading")
				: t("browse.nearbyHeading")}
		</h1>
	</div>
{:else}
	<QuickFiltersBar>
		<LocationChange allowExplore />
		<QuickFilters bind:openFilters />
		<CommandCenterTrigger />
	</QuickFiltersBar>
{/if}
{#if !ios && preferencesSnapshot().exploreGeohash}
	<div role="status" class="sr-only">{t("browse.explore.heading")}</div>
{/if}
<GridFilters bind:open={openFilters.all} />
