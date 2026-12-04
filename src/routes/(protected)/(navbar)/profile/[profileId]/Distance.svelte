<script lang="ts">
	import MapPinIcon from "phosphor-svelte/lib/MapPinIcon";
	import NavigationArrowIcon from "phosphor-svelte/lib/NavigationArrowIcon";

	import DistanceFormatted from "#lib/components/profile/DistanceFormatted.svelte";
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";

	let {
		distance,
		interactive = false,
	}: { distance: number | null; interactive?: boolean } = $props();

	let expanded = $state(false);
	const panelId = $props.id();
</script>

{#if distance !== null && Number.isFinite(distance) && distance >= 0}
	{#if interactive}
		<div class="flex min-w-0 flex-col items-start gap-1">
			<Button
				variant="outline"
				size="sm"
				class="min-h-11 gap-1.5 rounded-xl border-border bg-secondary text-primary"
				aria-expanded={expanded}
				aria-controls={panelId}
				onclick={() => (expanded = !expanded)}
			>
				<MapPinIcon weight="fill" />
				<span class="sr-only">{t("common.filters.distance.label")}: </span>
				<DistanceFormatted {distance} />
			</Button>
			<div
				id={panelId}
				hidden={!expanded}
				class="max-w-64 rounded-xl border border-border bg-card p-3 text-sm text-card-foreground"
			>
				<p class="text-xs text-muted-foreground">
					{t("profile.distance.description")}
				</p>
			</div>
		</div>
	{:else}
		<span class="flex items-center gap-1 whitespace-nowrap">
			<NavigationArrowIcon weight="fill" class="shrink-0 rotate-y-180" />
			<DistanceFormatted {distance} />
		</span>
	{/if}
{/if}
