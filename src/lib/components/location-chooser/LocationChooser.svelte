<script lang="ts">
	import { onMount, untrack } from "svelte";

	import { registerAccountCache } from "#lib/api/account-caches.ts";
	import {
		preferencesLoaded,
		preferencesSnapshot,
	} from "#lib/app-data/preferences.svelte.ts";
	import Button from "#lib/components/ui/button/button.svelte";
	import { Label } from "#lib/components/ui/label/index.ts";
	import * as ResponsiveDialog from "#lib/components/ui/responsive-dialog/index.ts";
	import { Switch } from "#lib/components/ui/switch/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { autoLocation } from "#lib/location/auto-location.ts";
	import { reportLocationFailure } from "#lib/location/location-feedback.ts";
	import { locationRequest } from "#lib/location/location-request.svelte.ts";
	import { encodeGeohash } from "#lib/model/geohash.ts";
	import { isMobilePlatform } from "#lib/platform/os.ts";
	import { Generation } from "#lib/util/generation.ts";
	import { PIN_ZOOM } from "./constants";
	import GeoMapPicker from "./GeoMapPicker.svelte";
	import SavedLocations from "./SavedLocations.svelte";

	let {
		onSubmit,
		onExplore,
		open = $bindable(),
		pinPos = $bindable(),
	}: {
		onSubmit: (submission: {
			geohash: string;
			autoUpdateLocation: boolean;
		}) => void;
		onExplore?: (geohash: string | null) => void | Promise<void>;
		open: boolean;
		pinPos?: { lat: number; lon: number } | undefined;
	} = $props();

	const gpsAvailable = isMobilePlatform();

	const choices = new Generation();
	let goTo = $state<{ lat: number; lon: number; zoom: number }>();
	let pendingAutoUpdate = $state<boolean | null>(null);
	const autoUpdateLocation = $derived(
		pendingAutoUpdate ?? preferencesSnapshot().autoUpdateLocation,
	);

	async function setAutoUpdateLocation(enabled: boolean) {
		if (!open) return;
		const choice = choices.next();
		// A saved place is a one-time pan, not a fallback when GPS unlocks.
		goTo = undefined;
		pendingAutoUpdate = enabled;
		if (!enabled) {
			locationRequest.abort();
			return;
		}
		const outcome = await locationRequest.run();
		if (!open || choices.isStale(choice)) return;
		if (outcome.status === "ok" || outcome.status === "aborted") return;
		pendingAutoUpdate = false;
		reportLocationFailure(outcome);
	}

	const fix = $derived(locationRequest.lastFix);
	$effect(() => {
		if (!open || !autoUpdateLocation || !fix) return;
		pinPos = { lat: fix.lat, lon: fix.lon };
	});

	$effect(() => {
		if (!open) return;
		pendingAutoUpdate = null;
		autoLocation.suspend();
		// untracked: a tracked read of the request's pending state would re-run
		// this effect and abort the fetch it just started
		untrack(() => void autoLocation.refreshStaleFix());
		return () => {
			choices.next();
			goTo = undefined;
			locationRequest.abort();
			autoLocation.resume();
		};
	});

	onMount(() =>
		registerAccountCache({
			reset: () => {
				choices.next();
				goTo = undefined;
				pendingAutoUpdate = null;
				open = false;
			},
		}),
	);

	function pickSavedLocation(coordinates: { lat: number; lon: number }) {
		if (!open) return;
		choices.next();
		// Picking a saved place is a manual choice, so GPS tracking stops,
		// as dragging the map would need it to.
		if (autoUpdateLocation) void setAutoUpdateLocation(false);
		pinPos = coordinates;
		goTo = { ...coordinates, zoom: PIN_ZOOM };
	}

	function onSubmitPin() {
		if (!open || !pinPos) return;
		const geohash = encodeGeohash({ lat: pinPos.lat, lon: pinPos.lon });
		const submission = { geohash, autoUpdateLocation };
		open = false;
		void onSubmit(submission);
	}
</script>

{#snippet mapPicker()}
	<GeoMapPicker
		bind:pinPos
		initialView={pinPos ? { ...pinPos, zoom: PIN_ZOOM } : undefined}
		locked={autoUpdateLocation}
		{goTo}
	/>
{/snippet}
{#snippet saveButton()}
	<Button type="submit" disabled={!pinPos} onclick={onSubmitPin}>
		{t("common.actions.save")}
	</Button>
{/snippet}
{#snippet trackGpsAutomaticallySwitcher(opts?: {
	class: import("svelte/elements").ClassValue;
})}
	<Label for="track-gps-automatically" class={["px-3 py-1", opts?.class]}>
		<Switch
			id="track-gps-automatically"
			disabled={!preferencesLoaded()}
			data-autofocus={autoUpdateLocation || undefined}
			bind:checked={
				() => autoUpdateLocation,
				(newValue: boolean) => void setAutoUpdateLocation(newValue)
			}
		/>
		<span class="py-1">
			{t("browse.locationChooser.autoUpdate")}
		</span>
	</Label>
{/snippet}
<ResponsiveDialog.Root bind:open>
	{#snippet children({ desktop })}
		<ResponsiveDialog.Content
			class="flex flex-col"
			dialogClass="h-[calc(var(--screen-safe)-4rem)] sm:max-w-200"
			drawerClass="location-drawer mt-auto! h-auto! overflow-y-auto"
			data-autofocus
		>
			<ResponsiveDialog.Header class="shrink-0 px-1 pt-3 text-left">
				<ResponsiveDialog.Title>
					{t("browse.locationChooser.a11y.title")}
				</ResponsiveDialog.Title>
				<ResponsiveDialog.Description class="sr-only">
					{t("browse.locationChooser.a11y.description")}
				</ResponsiveDialog.Description>
			</ResponsiveDialog.Header>
			<div
				class={[
					"touch-manipulation overflow-clip rounded-lg",
					{
						"min-h-0 flex-1": desktop,
						"compact-location-map mt-2 mb-1": !desktop,
					},
				]}
				data-vaul-no-drag
			>
				{@render mapPicker()}
			</div>
			<SavedLocations {pinPos} onPick={pickSavedLocation} />
			{#if onExplore}
				<div class="grid gap-2 px-1">
					<p class="text-xs text-muted-foreground">
						{t("browse.explore.description")}
					</p>
					<Button
						variant="outline"
						disabled={!pinPos}
						onclick={() => {
							if (pinPos) {
								open = false;
								void onExplore?.(encodeGeohash(pinPos));
							}
						}}>{t("browse.explore.here")}</Button
					>
					{#if preferencesSnapshot().exploreGeohash}
						<Button
							variant="ghost"
							onclick={() => {
								open = false;
								void onExplore?.(null);
							}}>{t("browse.explore.nearby")}</Button
						>
					{/if}
				</div>
			{/if}
			<ResponsiveDialog.Footer
				dialogClass={{ "sm:justify-between": gpsAvailable }}
				drawerClass="pt-2"
			>
				{#if gpsAvailable}
					{@render trackGpsAutomaticallySwitcher({
						class: desktop ? "-ms-3" : "-ms-2.75",
					})}
				{/if}
				{@render saveButton()}
			</ResponsiveDialog.Footer>
		</ResponsiveDialog.Content>
	{/snippet}
</ResponsiveDialog.Root>

<style>
	:global(.location-drawer[data-vaul-drawer-direction="bottom"]) {
		--location-bottom-clearance: max(2rem, var(--safe-area-bottom));
		margin-bottom: var(--location-bottom-clearance);
		max-height: min(
			76dvh,
			calc(
				100dvh - var(--safe-area-top) -
					var(--location-bottom-clearance) - 1rem
			)
		);
	}

	.compact-location-map {
		min-height: 10.5rem;
		height: clamp(12rem, 47dvh, 28rem);
	}
</style>
