// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { encodeGeohash } from "#lib/model/geohash.ts";
import { runningOn } from "#lib/test/platform.ts";

const { preferencesSnapshotMock, setPreferencesMock } = vi.hoisted(() => ({
	preferencesSnapshotMock: vi.fn(),
	setPreferencesMock: vi.fn(),
}));

vi.mock("#lib/app-data/preferences.svelte.ts", () => ({
	preferencesSnapshot: preferencesSnapshotMock,
	preferencesLoaded: () => true,
	setPreferences: setPreferencesMock,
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

const LocationChange = (await import("./LocationChange.svelte")).default;

const changeLocationButton = () =>
	screen.getByRole("button", { name: "Change location" });
const saveButton = () => screen.getByRole("button", { name: "Save" });
const chooserState = () => screen.queryByRole("dialog")?.dataset.state;

describe("LocationChange", () => {
	beforeEach(() => {
		runningOn("android");
		preferencesSnapshotMock.mockReturnValue({
			autoUpdateLocation: false,
			geohash: encodeGeohash({ lat: 48.8566, lon: 2.3522 }),
		});
	});

	afterEach(() => {
		cleanup();
		vi.resetAllMocks();
	});

	it("keeps a chooser reopened while the previous save is still being written", async () => {
		const { promise: write, resolve: finishWrite } =
			Promise.withResolvers<void>();
		setPreferencesMock.mockReturnValue(write);
		render(LocationChange);

		await fireEvent.click(changeLocationButton());
		await fireEvent.click(saveButton());
		await vi.waitFor(() => expect(chooserState()).toBeUndefined());
		await fireEvent.click(changeLocationButton());
		await vi.waitFor(() => expect(chooserState()).toBe("open"));

		finishWrite();
		await write;
		await tick();

		expect(setPreferencesMock).toHaveBeenCalledOnce();
		expect(chooserState()).toBe("open");
	});

	it("browses the pin without changing the saved location", async () => {
		setPreferencesMock.mockResolvedValue(undefined);
		render(LocationChange, { props: { allowExplore: true } });

		await fireEvent.click(changeLocationButton());
		await fireEvent.click(
			screen.getByRole("button", { name: "Browse here" }),
		);

		await vi.waitFor(() =>
			expect(setPreferencesMock).toHaveBeenCalledOnce(),
		);
		expect(setPreferencesMock.mock.calls[0]?.[0]).toEqual({
			exploreGeohash: expect.any(String),
		});
	});

	it("returns to the saved location without rewriting it", async () => {
		preferencesSnapshotMock.mockReturnValue({
			autoUpdateLocation: false,
			exploreGeohash: encodeGeohash({ lat: 52.52, lon: 13.405 }),
			geohash: encodeGeohash({ lat: 48.8566, lon: 2.3522 }),
		});
		setPreferencesMock.mockResolvedValue(undefined);
		render(LocationChange, { props: { allowExplore: true } });

		await fireEvent.click(
			screen.getByRole("button", { name: "Browsing another area" }),
		);
		await fireEvent.click(
			screen.getByRole("button", { name: "Back to my location" }),
		);

		await vi.waitFor(() =>
			expect(setPreferencesMock).toHaveBeenCalledExactlyOnceWith({
				exploreGeohash: null,
			}),
		);
	});
});
