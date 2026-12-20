import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchRestMock } = vi.hoisted(() => ({ fetchRestMock: vi.fn() }));

vi.mock("#lib/api/transport.ts", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/api/transport.ts")>()),
	fetchRest: fetchRestMock,
}));

import {
	createTravelPlan,
	deleteTravelPlan,
	getTravelPlans,
	updateTravelPlan,
} from "./travel";

function response(data: unknown) {
	return {
		jsonParsed: (schema: { parse: (value: unknown) => unknown }) =>
			schema.parse(data),
		assertOk: () => undefined,
	};
}

const plan = {
	endDate: 2,
	geohash: "u33dc0c",
	travelPlanId: 9,
	locationName: "Berlin",
	showOnProfile: true,
	startDate: 1,
};

beforeEach(() => fetchRestMock.mockReset());

describe("travel plans", () => {
	it("loads a profile's travel plans", async () => {
		fetchRestMock.mockResolvedValue(response({ travelPlans: [plan] }));

		await expect(getTravelPlans(42)).resolves.toEqual([plan]);
		expect(fetchRestMock).toHaveBeenCalledWith("/v6/profiles/travel/42");
	});

	it("creates, updates and deletes a travel plan", async () => {
		fetchRestMock.mockResolvedValue(response({}));
		const body = {
			profileId: 42,
			geohash: "u33dc0c",
			startDate: 1,
			endDate: 2,
			showOnProfile: true,
			notes: null,
		};

		await createTravelPlan(body);
		await updateTravelPlan({ ...body, travelPlanId: 9 });
		await deleteTravelPlan(9);

		expect(fetchRestMock).toHaveBeenNthCalledWith(
			1,
			"/v6/profiles/travel",
			{ method: "POST", body },
		);
		expect(fetchRestMock).toHaveBeenNthCalledWith(
			2,
			"/v6/profiles/travel/update",
			{ method: "POST", body: { ...body, travelPlanId: 9 } },
		);
		expect(fetchRestMock).toHaveBeenNthCalledWith(
			3,
			"/v6/profiles/travel/9",
			{ method: "DELETE" },
		);
	});
});
