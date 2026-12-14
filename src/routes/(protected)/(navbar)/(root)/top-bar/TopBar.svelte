<script lang="ts">
	import MagnifyingGlassIcon from "phosphor-svelte/lib/MagnifyingGlassIcon";
	import SlidersHorizontalIcon from "phosphor-svelte/lib/SlidersHorizontalIcon";

	import { commandCenterState } from "#lib/components/command-center/command-center-state.svelte.ts";
	import CommandCenterTrigger from "#lib/components/command-center/CommandCenterTrigger.svelte";
	import QuickFiltersBar from "#lib/components/filters/QuickFiltersBar.svelte";
	import LocationChange from "#lib/components/location-chooser/LocationChange.svelte";
	import ReferenceHeading from "#lib/components/shared/ReferenceHeading.svelte";
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import GridFilters from "../GridFilters.svelte";
	import QuickFilters from "./QuickFilters.svelte";

	const ios = currentPlatform() === "ios";
	let openFilters = $state({ all: false, age: false, position: false });
</script>

{#snippet heading()}
	<div class="px-3">
		<div class="mb-2 flex min-h-11 items-center gap-2">
			<LocationChange registerChip={false} showLabel />
			<Button
				variant="outline"
				size="icon-lg"
				class="size-11 rounded-lg bg-card"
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
				class="size-11 rounded-lg bg-card"
				aria-label={t("common.commandDialog.a11y.title")}
				onclick={() => (commandCenterState.open = true)}
			>
				<MagnifyingGlassIcon class="size-5!" aria-hidden="true" />
			</Button>
		</div>
		<ReferenceHeading title={t("browse.nearbyHeading")} />
	</div>
{/snippet}

<QuickFiltersBar
	heading={ios ? heading : undefined}
	contentClass={{
		"mt-0 gap-1.5 px-3 pb-2 pt-0 [&_button]:min-h-11 [&_button]:px-3": ios,
	}}
>
	{#if !ios}
		<LocationChange />
		<QuickFilters bind:openFilters />
		<CommandCenterTrigger />
	{/if}
</QuickFiltersBar>
<GridFilters bind:open={openFilters.all} />
