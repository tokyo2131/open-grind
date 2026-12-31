// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";

const { getPlaces, getTravelPlans } = vi.hoisted(() => ({
	getPlaces: vi.fn(),
	getTravelPlans: vi.fn(),
}));

vi.mock("#lib/api/browse/location.ts", () => ({ getPlaces }));
vi.mock("#lib/api/users/travel.ts", () => ({
	getTravelPlans,
	createTravelPlan: vi.fn(),
	updateTravelPlan: vi.fn(),
	deleteTravelPlan: vi.fn(),
}));

import TravelPlansSection from "./TravelPlansSection.svelte";

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

it("shows a search failure instead of leaving Find stuck", async () => {
	getTravelPlans.mockResolvedValue([]);
	getPlaces.mockRejectedValue(new Error("Place search timed out."));
	render(TravelPlansSection, { props: { profileId: 1 } });

	await fireEvent.input(screen.getByPlaceholderText("City or place"), {
		target: { value: "Vienna" },
	});
	await fireEvent.click(screen.getByRole("button", { name: "Find" }));

	expect(
		await screen.findByText("Couldn’t search for that place"),
	).toBeTruthy();
});
