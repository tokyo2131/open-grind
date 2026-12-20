<script lang="ts">
	import { t } from "#lib/i18n/index.ts";
	import type { TravelPlan } from "#lib/model/users/profiles.ts";

	let { plans, own = false }: { plans: TravelPlan[]; own?: boolean } =
		$props();

	const visible = $derived(
		plans.filter((plan) => own || plan.showOnProfile !== false),
	);

	function day(value: number | null): string {
		if (value === null) return "";
		return new Date(value).toISOString().slice(0, 10);
	}
</script>

{#if visible.length > 0}
	<ul class="flex flex-col gap-1" data-slot="profile-travel-plans">
		{#each visible as plan (plan.travelPlanId ?? plan.geohash)}
			<li class="text-sm">
				{plan.locationName}
				<span class="text-muted-foreground">
					{day(plan.startDate)} – {day(plan.endDate)}
				</span>
				{#if own && plan.showOnProfile === false}
					<span class="text-xs text-muted-foreground">
						{t("profile.travel.hidden")}
					</span>
				{/if}
			</li>
		{/each}
	</ul>
{/if}
