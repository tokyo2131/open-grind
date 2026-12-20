import type { TravelPlan } from "#lib/model/users/profiles.ts";

let nextId = 1;
const plans = new Map<number, TravelPlan[]>();

export function demoTravelPlans(profileId: number): TravelPlan[] {
	return plans.get(profileId) ?? [];
}

export function demoCreateTravelPlan(
	profileId: number,
	plan: Omit<TravelPlan, "travelPlanId" | "locationName"> & {
		locationName?: string;
	},
): void {
	const next: TravelPlan = {
		travelPlanId: nextId++,
		locationName: plan.locationName ?? plan.geohash,
		geohash: plan.geohash,
		startDate: plan.startDate,
		endDate: plan.endDate,
		showOnProfile: plan.showOnProfile,
	};
	plans.set(profileId, [...demoTravelPlans(profileId), next]);
}

export function demoUpdateTravelPlan(
	profileId: number,
	plan: TravelPlan,
): void {
	plans.set(
		profileId,
		demoTravelPlans(profileId).map((current) =>
			current.travelPlanId === plan.travelPlanId ? plan : current,
		),
	);
}

export function demoDeleteTravelPlan(travelPlanId: number): void {
	for (const [profileId, current] of plans) {
		plans.set(
			profileId,
			current.filter((plan) => plan.travelPlanId !== travelPlanId),
		);
	}
}
