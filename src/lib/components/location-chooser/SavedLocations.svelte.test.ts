// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { Map } from "leaflet";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	type SavedLocation,
	savedLocationCenter,
	withSavedLocation,
} from "#lib/location/saved-locations.ts";
import { encodeGeohash } from "#lib/model/geohash.ts";
import { runningOn } from "#lib/test/platform.ts";
import { stubMapResizeObserver } from "./map-test-helpers";

const store = vi.hoisted(() => ({
	saveLocation: vi.fn(),
	renameSavedLocation: vi.fn(),
	moveSavedLocation: vi.fn(),
	reorderSavedLocation: vi.fn(),
	removeSavedLocation: vi.fn(),
}));

let saved = $state<SavedLocation[]>([]);

vi.mock("#lib/location/saved-locations-store.ts", () => ({
	...store,
	savedLocations: () => saved,
}));
vi.mock("#lib/app-data/preferences.svelte.ts", () => ({
	preferencesSnapshot: () => ({ autoUpdateLocation: false, geohash: null }),
	preferencesLoaded: () => true,
	setPreferences: vi.fn(),
}));
vi.mock("#lib/location/auto-location.ts", () => ({
	autoLocation: {
		suspend: vi.fn(),
		resume: vi.fn(),
		refreshStaleFix: vi.fn(),
	},
}));
vi.mock("#lib/location/location-request.svelte.ts", () => ({
	locationRequest: {
		run: vi.fn(),
		abort: vi.fn(),
		pending: false,
		lastFix: null,
	},
}));
vi.mock("#lib/util/breakpoints.svelte.ts", () => ({
	above: () => ({ current: true }),
}));

const LocationChooser = (await import("./LocationChooser.svelte")).default;
await import("./GeoMap.svelte");

const PARIS = { lat: 48.8566, lon: 2.3522 };
const MANCHESTER = { lat: 53.48095, lon: -2.23743 };
const LONDON = { lat: 51.50735, lon: -0.12776 };

function open() {
	const onSubmit = vi.fn();
	render(LocationChooser, { props: { onSubmit, open: true, pinPos: PARIS } });
	return onSubmit;
}

describe("saved places in the location chooser", () => {
	beforeEach(() => {
		runningOn("ios");
		stubMapResizeObserver();
		saved = withSavedLocation(
			withSavedLocation([], { name: "Home", coordinates: MANCHESTER }),
			{ name: "Work", coordinates: LONDON },
		);
		for (const fn of Object.values(store)) fn.mockResolvedValue(undefined);
	});

	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it("moves the map to a saved place and saves it as the location", async () => {
		const setView = vi.spyOn(Map.prototype, "setView");
		const onSubmit = open();
		await screen.findByRole("button", { name: "Go to current location" });
		const map = setView.mock.instances[0];
		if (!(map instanceof Map)) throw new Error("Map was not mounted");

		const home = screen.getByRole("button", { name: "Home" });
		expect(home.getAttribute("aria-pressed")).toBe("false");
		await fireEvent.click(home);

		const center = savedLocationCenter(saved[0]!);
		await vi.waitFor(() =>
			expect(map.getCenter().lat).toBeCloseTo(center.lat, 4),
		);
		expect(
			screen
				.getByRole("button", { name: "Home" })
				.getAttribute("aria-pressed"),
		).toBe("true");

		await fireEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
			geohash: encodeGeohash(center),
			autoUpdateLocation: false,
		});
	});

	it("names and saves the current pin", async () => {
		open();
		await fireEvent.click(screen.getByRole("button", { name: "Save pin" }));
		const name = screen.getByRole("textbox", { name: "Place name" });
		const confirm = screen.getByRole("button", { name: "Save place" });
		expect((confirm as HTMLButtonElement).disabled).toBe(true);
		await fireEvent.input(name, { target: { value: "Gym" } });
		await fireEvent.click(confirm);
		expect(store.saveLocation).toHaveBeenCalledExactlyOnceWith({
			name: "Gym",
			coordinates: PARIS,
		});
		await vi.waitFor(() =>
			expect(screen.queryByRole("textbox", { name: "Place name" })).toBe(
				null,
			),
		);
	});

	it("shows why a save failed", async () => {
		const { SavedLocationError } =
			await import("#lib/location/saved-locations.ts");
		store.saveLocation.mockRejectedValue(new SavedLocationError("full"));
		open();
		await fireEvent.click(screen.getByRole("button", { name: "Save pin" }));
		await fireEvent.input(
			screen.getByRole("textbox", { name: "Place name" }),
			{ target: { value: "Gym" } },
		);
		await fireEvent.click(
			screen.getByRole("button", { name: "Save place" }),
		);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"up to 20 places",
		);
	});

	it("renames, re-pins, reorders and deletes saved places", async () => {
		open();
		const [home, work] = saved;
		await fireEvent.click(screen.getByRole("button", { name: "Edit" }));

		const rename = screen.getByRole("textbox", { name: "Rename Home" });
		await fireEvent.change(rename, { target: { value: "Flat" } });
		expect(store.renameSavedLocation).toHaveBeenCalledWith({
			id: home!.id,
			name: "Flat",
		});

		await fireEvent.click(
			screen.getByRole("button", { name: "Move Work to the pin" }),
		);
		expect(store.moveSavedLocation).toHaveBeenCalledWith({
			id: work!.id,
			coordinates: PARIS,
		});

		expect(
			(
				screen.getByRole("button", {
					name: "Move Home earlier",
				}) as HTMLButtonElement
			).disabled,
		).toBe(true);
		await fireEvent.click(
			screen.getByRole("button", { name: "Move Work earlier" }),
		);
		expect(store.reorderSavedLocation).toHaveBeenCalledWith({
			id: work!.id,
			offset: -1,
		});

		await fireEvent.click(
			screen.getByRole("button", { name: "Delete Work" }),
		);
		expect(store.removeSavedLocation).toHaveBeenCalledWith(work!.id);

		await fireEvent.click(screen.getByRole("button", { name: "Done" }));
		expect(screen.getByRole("button", { name: "Home" })).toBeTruthy();
	});

	it("explains where saved places are kept when there are none", () => {
		saved = [];
		open();
		expect(screen.getByText(/stay on this device/)).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Edit" })).toBe(null);
	});
});
