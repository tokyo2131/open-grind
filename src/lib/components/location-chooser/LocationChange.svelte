<script lang="ts">
	import MapPinIcon from "phosphor-svelte/lib/MapPinIcon";

	import { showErrorToast } from "#lib/api/error-toast.ts";
	import {
		preferencesSnapshot,
		setPreferences,
	} from "#lib/app-data/preferences.svelte.ts";
	import {
		insideQuickFilterBar,
		quickFilterChips,
	} from "#lib/components/filters/quick-filter-chips.svelte.ts";
	import LocationChooser from "#lib/components/location-chooser/LocationChooser.svelte";
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { decodeGeohash } from "#lib/model/geohash.ts";

	let {
		class: className,
		registerChip = true,
		showLabel = false,
		allowExplore = false,
	}: {
		class?: import("svelte/elements").ClassValue;
		registerChip?: boolean;
		showLabel?: boolean;
		allowExplore?: boolean;
	} = $props();

	const chips = insideQuickFilterBar() ? quickFilterChips() : undefined;
	const autoUpdatingId = $props.id();

	let pinPos: { lat: number; lon: number } | undefined = $state();
	let geoMapPickerOpen = $state(false);

	async function onSubmit(submission: {
		geohash: string;
		autoUpdateLocation: boolean;
	}) {
		try {
			await setPreferences({ ...submission, exploreGeohash: null });
		} catch (error) {
			console.error(error);
			showErrorToast({
				label: t("common.location.errors.saveFailed"),
				error,
			});
		}
	}

	async function onExplore(exploreGeohash: string | null) {
		try {
			await setPreferences({ exploreGeohash });
		} catch (error) {
			console.error(error);
			showErrorToast({
				label: t("common.location.errors.saveFailed"),
				error,
			});
		}
	}

	function openPicker() {
		const preferences = preferencesSnapshot();
		const geohash =
			allowExplore && preferences.exploreGeohash
				? preferences.exploreGeohash
				: preferences.geohash;
		pinPos = geohash ? decodeGeohash(geohash) : undefined;
		geoMapPickerOpen = true;
	}

	const autoUpdateLocation = $derived(
		preferencesSnapshot().autoUpdateLocation,
	);
	const exploring = $derived(
		allowExplore && (preferencesSnapshot().exploreGeohash ?? null) !== null,
	);
</script>

<div
	class={[
		"relative flex",
		{ "min-w-0 flex-1": showLabel, "shrink-0": !showLabel },
	]}
>
	<Button
		variant="secondary"
		class={[
			"relative h-11 overflow-clip transition-none active:translate-y-px",
			{
				"w-11 p-0 *:absolute *:top-1/2 *:left-1/2 *:flex *:-translate-1/2 *:items-center *:justify-center *:gap-1.5":
					!showLabel,
				"min-w-0 flex-1 justify-start rounded-lg border border-border bg-card px-3":
					showLabel,
			},
			className,
		]}
		aria-label={exploring
			? t("browse.locationChange.a11y.exploring")
			: t("browse.locationChange.a11y.change")}
		aria-haspopup="dialog"
		aria-expanded={geoMapPickerOpen}
		aria-describedby={autoUpdateLocation ? autoUpdatingId : undefined}
		onclick={openPicker}
		{@attach registerChip ? chips?.chip("location") : undefined}
	>
		<MapPinIcon aria-hidden="true" weight="fill" />
		{#if showLabel}<span class="truncate"
				>{exploring
					? t("browse.locationChange.a11y.exploring")
					: t("browse.locationChange.a11y.change")}</span
			>{/if}
	</Button>
	{#if autoUpdateLocation}
		<span
			data-slot="tracking-dot"
			class="pointer-events-none absolute inset-e-1.5 top-1.5 size-1 rounded-full bg-destructive"
		>
			<span id={autoUpdatingId} hidden>
				{t("browse.locationChange.a11y.autoUpdating")}
			</span>
		</span>
	{/if}
</div>
<LocationChooser
	{onSubmit}
	{onExplore}
	{allowExplore}
	bind:open={geoMapPickerOpen}
	bind:pinPos
/>
