import z from "zod";

import { fetchRest } from "#lib/api/transport.ts";
import {
	type TravelPlan,
	travelPlanSchema,
} from "#lib/model/users/profiles.ts";

const travelPlansResponseSchema = z.object({
	travelPlans: z.array(travelPlanSchema).default([]),
});

export type TravelPlanMutation = {
	travelPlanId?: number;
	profileId: number;
	geohash: string;
	startDate: number;
	endDate: number;
	showOnProfile: boolean;
	notes: string | null;
};

export async function getTravelPlans(profileId: number): Promise<TravelPlan[]> {
	const response = await fetchRest(`/v6/profiles/travel/${profileId}`).then(
		(res) => res.jsonParsed(travelPlansResponseSchema),
	);
	return response.travelPlans;
}

export async function createTravelPlan(
	plan: TravelPlanMutation,
): Promise<void> {
	await fetchRest("/v6/profiles/travel", { method: "POST", body: plan }).then(
		(res) => res.assertOk(),
	);
}

export async function updateTravelPlan(
	plan: TravelPlanMutation & { travelPlanId: number },
): Promise<void> {
	await fetchRest("/v6/profiles/travel/update", {
		method: "POST",
		body: plan,
	}).then((res) => res.assertOk());
}

export async function deleteTravelPlan(travelPlanId: number): Promise<void> {
	await fetchRest(`/v6/profiles/travel/${travelPlanId}`, {
		method: "DELETE",
	}).then((res) => res.assertOk());
}
