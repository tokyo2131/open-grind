// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runningOn } from "#lib/test/platform.ts";

let desktop = false;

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
vi.mock("#lib/location/location-feedback.ts", () => ({
	reportLocationFailure: vi.fn(),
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
	above: () => ({
		get current() {
			return desktop;
		},
	}),
}));

const LocationChooser = (await import("./LocationChooser.svelte")).default;
await import("./GeoMap.svelte");

const PARIS = { lat: 48.8566, lon: 2.3522 };

beforeEach(() => {
	runningOn("ios");
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

async function mapWrapper() {
	render(LocationChooser, {
		props: { onSubmit: vi.fn(), open: true, pinPos: PARIS },
	});
	const container = await vi.waitFor(() => {
		const found = document.querySelector(".leaflet-container");
		if (!found) throw new Error("map not mounted");
		return found;
	});
	const wrapper = container.closest("[data-vaul-no-drag]");
	if (!wrapper) throw new Error("map wrapper missing");
	return wrapper;
}

describe("LocationChooser map layout", () => {
	it("uses the compact, height-capped map on phones", async () => {
		desktop = false;
		const wrapper = await mapWrapper();
		expect(wrapper.classList.contains("compact-location-map")).toBe(true);
		expect(wrapper.classList.contains("flex-1")).toBe(false);
		expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
	});

	it("lets the map fill the dialog on wide screens", async () => {
		desktop = true;
		const wrapper = await mapWrapper();
		expect(wrapper.classList.contains("compact-location-map")).toBe(false);
		expect(wrapper.classList.contains("flex-1")).toBe(true);
	});
});
