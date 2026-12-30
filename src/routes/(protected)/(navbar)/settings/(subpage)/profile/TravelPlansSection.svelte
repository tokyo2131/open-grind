<script lang="ts">
	import { onMount } from "svelte";

	import { getPlaces } from "#lib/api/browse/location.ts";
	import {
		createTravelPlan,
		deleteTravelPlan,
		getTravelPlans,
		updateTravelPlan,
	} from "#lib/api/users/travel.ts";
	import { t } from "#lib/i18n/index.ts";
	import { encodeGeohash } from "#lib/model/geohash.ts";
	import type { TravelPlan } from "#lib/model/users/profiles.ts";

	let { profileId }: { profileId: number } = $props();

	let plans = $state<TravelPlan[]>([]);
	let error = $state<string | null>(null);
	let query = $state("");
	let locationName = $state("");
	let geohash = $state("");
	let start = $state("");
	let end = $state("");
	let showOnProfile = $state(true);
	let editingId = $state<number | null>(null);

	async function reload() {
		try {
			plans = await getTravelPlans(profileId);
			error = null;
		} catch {
			error = t("settings.profile.travel.loadFailed");
		}
	}

	onMount(() => {
		void reload();
	});

	async function findPlace() {
		try {
			const places = await getPlaces({ query: query.trim() });
			const place = places.places[0];
			if (!place) {
				error = t("settings.profile.travel.placeMissing");
				return;
			}
			locationName = place.name;
			geohash = encodeGeohash({ lat: place.lat, lon: place.lon });
			error = null;
		} catch {
			error = t("settings.profile.travel.placeSearchFailed");
		}
	}

	function dateValue(value: number | null): string {
		if (value === null) return "";
		return new Date(value).toISOString().slice(0, 10);
	}

	function startEdit(plan: TravelPlan) {
		editingId = plan.travelPlanId;
		locationName = plan.locationName;
		geohash = plan.geohash;
		start = dateValue(plan.startDate);
		end = dateValue(plan.endDate);
		showOnProfile = plan.showOnProfile !== false;
	}

	function resetForm() {
		editingId = null;
		query = "";
		locationName = "";
		geohash = "";
		start = "";
		end = "";
		showOnProfile = true;
	}

	async function save() {
		if (!geohash || !start || !end) {
			error = t("settings.profile.travel.incomplete");
			return;
		}
		const body = {
			profileId,
			geohash,
			startDate: Date.parse(`${start}T00:00:00Z`),
			endDate: Date.parse(`${end}T00:00:00Z`),
			showOnProfile,
			notes: null,
		};
		try {
			if (editingId === null) await createTravelPlan(body);
			else await updateTravelPlan({ ...body, travelPlanId: editingId });
			resetForm();
			await reload();
		} catch {
			error = t("settings.profile.travel.saveFailed");
		}
	}

	async function remove(plan: TravelPlan) {
		if (plan.travelPlanId === null) return;
		try {
			await deleteTravelPlan(plan.travelPlanId);
			await reload();
		} catch {
			error = t("settings.profile.travel.deleteFailed");
		}
	}
</script>

<section class="flex flex-col gap-3" data-slot="travel-plans">
	{#if error}
		<p class="text-sm text-destructive">{error}</p>
	{/if}
	<ul class="flex flex-col gap-2">
		{#each plans as plan (plan.travelPlanId ?? plan.geohash)}
			<li
				class="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
			>
				<div>
					<p class="text-sm font-medium">{plan.locationName}</p>
					<p class="text-xs text-muted-foreground">
						{dateValue(plan.startDate)} – {dateValue(plan.endDate)}
					</p>
				</div>
				<div class="flex gap-2">
					<button
						type="button"
						class="text-sm"
						onclick={() => startEdit(plan)}
					>
						{t("settings.profile.travel.edit")}
					</button>
					<button
						type="button"
						class="text-sm"
						onclick={() => void remove(plan)}
					>
						{t("settings.profile.travel.delete")}
					</button>
				</div>
			</li>
		{/each}
	</ul>
	<form
		class="flex flex-col gap-2"
		onsubmit={(event) => {
			event.preventDefault();
			void save();
		}}
	>
		<div class="flex gap-2">
			<input
				class="min-h-11 flex-1 rounded-lg border px-3"
				placeholder={t("settings.profile.travel.placePlaceholder")}
				bind:value={query}
			/>
			<button
				type="button"
				class="px-3 text-sm"
				onclick={() => void findPlace()}
			>
				{t("settings.profile.travel.findPlace")}
			</button>
		</div>
		{#if locationName}
			<p class="text-sm">{locationName}</p>
		{/if}
		<label class="text-sm">
			{t("settings.profile.travel.start")}
			<input
				class="mt-1 min-h-11 w-full rounded-lg border px-3"
				type="date"
				bind:value={start}
			/>
		</label>
		<label class="text-sm">
			{t("settings.profile.travel.end")}
			<input
				class="mt-1 min-h-11 w-full rounded-lg border px-3"
				type="date"
				bind:value={end}
			/>
		</label>
		<label class="flex items-center gap-2 text-sm">
			<input type="checkbox" bind:checked={showOnProfile} />
			{t("settings.profile.travel.showOnProfile")}
		</label>
		<button
			type="submit"
			class="min-h-11 rounded-lg bg-secondary px-3 text-sm"
		>
			{editingId === null
				? t("settings.profile.travel.add")
				: t("settings.profile.travel.save")}
		</button>
	</form>
</section>
