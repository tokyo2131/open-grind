import {
	demoCreateTravelPlan,
	demoDeleteTravelPlan,
	demoTravelPlans,
	demoUpdateTravelPlan,
} from "./mock/travel";

type DemoResponse = { status: number; body: unknown };

function ok(body: unknown): DemoResponse {
	return { status: 200, body };
}

export function demoTravelRoute({
	method,
	rawPath,
	body,
	segments,
}: {
	method: string;
	rawPath: string;
	body: unknown;
	segments: string[];
}): DemoResponse | null {
	if (method === "GET" && rawPath.startsWith("/v6/profiles/travel/")) {
		return ok({ travelPlans: demoTravelPlans(Number(segments.at(-1))) });
	}
	if (method === "POST" && rawPath === "/v6/profiles/travel") {
		const plan = body as {
			profileId: number;
			geohash: string;
			startDate: number;
			endDate: number;
			showOnProfile: boolean;
		};
		demoCreateTravelPlan(plan.profileId, plan);
		return ok({});
	}
	if (method === "POST" && rawPath === "/v6/profiles/travel/update") {
		const plan = body as {
			travelPlanId: number;
			profileId: number;
			geohash: string;
			startDate: number;
			endDate: number;
			showOnProfile: boolean;
			locationName?: string;
		};
		demoUpdateTravelPlan(plan.profileId, {
			travelPlanId: plan.travelPlanId,
			locationName: plan.locationName ?? plan.geohash,
			geohash: plan.geohash,
			startDate: plan.startDate,
			endDate: plan.endDate,
			showOnProfile: plan.showOnProfile,
		});
		return ok({});
	}
	if (method === "DELETE" && rawPath.startsWith("/v6/profiles/travel/")) {
		demoDeleteTravelPlan(Number(segments.at(-1)));
		return ok({});
	}
	return null;
}
