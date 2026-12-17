// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/svelte";
import { Map } from "leaflet";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("#lib/location/location-request.svelte.ts", () => ({
	locationRequest: { pending: false, lastFix: null },
}));
vi.mock("#lib/platform/os.ts", () => ({ isMobilePlatform: () => false }));
vi.mock("svelte/motion", async (original) => ({
	...(await original<typeof import("svelte/motion")>()),
	prefersReducedMotion: { current: true },
}));

const GeoMap = (await import("./GeoMap.svelte")).default;

const PARIS = { lat: 48.8566, lon: 2.3522 };
const START_ZOOM = 10;

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

async function mountMap(props: Record<string, unknown> = {}) {
	const setView = vi.spyOn(Map.prototype, "setView");
	const state = $state<{ pinPos?: { lat: number; lon: number } }>({
		pinPos: PARIS,
	});
	const { container } = render(GeoMap, {
		props: {
			get pinPos() {
				return state.pinPos;
			},
			set pinPos(value) {
				state.pinPos = value;
			},
			initialView: { ...PARIS, zoom: START_ZOOM },
			...props,
		},
	});
	await vi.waitFor(() => expect(setView.mock.instances.length).toBe(1));
	const map = setView.mock.instances[0];
	if (!(map instanceof Map)) throw new Error("Map was not mounted");
	// jsdom has no layout; give the map a size so a click maps to a latlng.
	Object.defineProperty(map.getContainer(), "clientWidth", { value: 400 });
	Object.defineProperty(map.getContainer(), "clientHeight", { value: 400 });
	map.invalidateSize({ animate: false });
	setView.mockClear();
	return { container, map, state, setView };
}

function tap(map: Map, detail: number, x = 300, y = 120, shift = false) {
	const init = {
		bubbles: true,
		cancelable: true,
		clientX: x,
		clientY: y,
		detail,
		shiftKey: shift,
	};
	const container = map.getContainer();
	flushSync(() => {
		container.dispatchEvent(
			new MouseEvent(detail === 0 ? "dblclick" : "click", init),
		);
	});
}

function doubleTap(map: Map, x = 300, y = 120, shift = false) {
	tap(map, 1, x, y, shift);
	tap(map, 2, x, y, shift);
	tap(map, 0, x, y, shift);
}

describe("GeoMap double tap", () => {
	it("turns off Leaflet's own double-click zoom", async () => {
		const { map } = await mountMap();
		expect(map.doubleClickZoom?.enabled()).toBe(false);
	});

	it("drops the pin on the first tap and ignores the second click of a double tap", async () => {
		const { map, state } = await mountMap();
		const spot = map.containerPointToLatLng([300, 120]).wrap();

		tap(map, 1);
		expect(state.pinPos?.lat).toBeCloseTo(spot.lat, 6);
		expect(state.pinPos?.lon).toBeCloseTo(spot.lng, 6);
		const pinAfterFirst = state.pinPos;
		const centerAfterFirst = map.getCenter();

		tap(map, 2, 50, 350);
		expect(state.pinPos).toEqual(pinAfterFirst);
		expect(map.getCenter()).toEqual(centerAfterFirst);
		expect(map.getZoom()).toBe(START_ZOOM);
	});

	it("zooms in exactly one step, centred on the tapped spot, and keeps the pin there", async () => {
		const { map, state } = await mountMap();
		const spot = map.containerPointToLatLng([300, 120]).wrap();

		doubleTap(map);

		expect(map.getZoom()).toBe(START_ZOOM + 1);
		expect(map.getCenter().lat).toBeCloseTo(spot.lat, 6);
		expect(map.getCenter().lng).toBeCloseTo(spot.lng, 6);
		expect(state.pinPos?.lat).toBeCloseTo(spot.lat, 6);
		expect(state.pinPos?.lon).toBeCloseTo(spot.lng, 6);
	});

	it("zooms out one step on a shift double click", async () => {
		const { map } = await mountMap();
		doubleTap(map, 300, 120, true);
		expect(map.getZoom()).toBe(START_ZOOM - 1);
	});

	it("does nothing while the map is locked", async () => {
		const { map, state } = await mountMap({ locked: true });
		doubleTap(map);
		expect(map.getZoom()).toBe(START_ZOOM);
		expect(state.pinPos).toEqual(PARIS);
	});
});
