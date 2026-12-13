import { beforeEach, describe, expect, it, vi } from "vitest";

const {
	getGridMock,
	resolveGeohashMock,
	setPreferencesMock,
	storedPreferences,
} = vi.hoisted(() => ({
	getGridMock: vi.fn(),
	resolveGeohashMock: vi.fn(),
	setPreferencesMock: vi.fn(),
	storedPreferences: {
		geohash: null as string | null,
		loaded: true,
		stayOnline: true,
	},
}));

vi.mock("./grid", () => ({
	getGrid: getGridMock,
	getCachedProfile: () => undefined,
	patchCachedProfile: vi.fn(),
	resolveLazyProfile: vi.fn(),
	setCachedProfile: vi.fn(),
}));
vi.mock("#lib/api/users/tags.ts", () => ({ getTags: vi.fn() }));
vi.mock("#lib/util/reconcile.ts", () => ({
	reconciler: { subscribe: () => () => {} },
}));
vi.mock("#lib/app-data/preferences.svelte.ts", () => ({
	getPreferences: () => Promise.resolve({}),
	preferencesLoaded: () => storedPreferences.loaded,
	preferencesSnapshot: () => storedPreferences,
	setPreferences: setPreferencesMock,
}));
vi.mock("#lib/api/error-toast.ts", () => ({ showErrorToast: vi.fn() }));
vi.mock("#lib/location/auto-location.ts", () => ({
	autoLocation: { resolveGeohash: resolveGeohashMock },
	BACKGROUND_FIX_MAX_AGE_MS: 6 * 60 * 1000,
}));

import { coarsenGeohash, encodeGeohash } from "#lib/model/geohash.ts";
import { gridState } from "./grid-state.svelte";

const HOME = "9q8yyk8ytpxr";
const NEXT = "u33dc0cpn3hy";
const STORED = coarsenGeohash(NEXT);

const page = (
	ids: number[],
	{ nextPage = null }: { nextPage?: number | null } = {},
) => ({ items: ids.map((id) => ({ id, type: "lazy" })), nextPage });

async function settle() {
	await vi.waitFor(() => expect(getGridMock).toHaveBeenCalled());
	await Promise.resolve();
}

beforeEach(async () => {
	storedPreferences.geohash = null;
	gridState.viewActive = false;
	resolveGeohashMock.mockReset();
	resolveGeohashMock.mockImplementation((geohash: string) =>
		Promise.resolve(geohash),
	);
	setPreferencesMock.mockReset();
	setPreferencesMock.mockResolvedValue(undefined);
	getGridMock.mockReset();
	getGridMock.mockResolvedValue(page([1]));
	gridState.reset();
	gridState.load(HOME);
	await settle();
	getGridMock.mockReset();
	getGridMock.mockResolvedValue(page([2]));
});

describe("live location", () => {
	it("fetches and persists the coarse cell of the fix", async () => {
		resolveGeohashMock.mockResolvedValue(NEXT);
		gridState.scrollY = 4000;

		await gridState.refresh();

		expect(getGridMock.mock.calls[0]?.[0]).toMatchObject({
			nearbyGeoHash: STORED,
		});
		expect(setPreferencesMock).toHaveBeenCalledExactlyOnceWith({
			geohash: STORED,
		});
		expect(gridState.items.map((item) => item.id)).toEqual([2]);
		expect(gridState.loading).toBe(false);
		expect(gridState.scrollY).toBe(4000);
	});

	it("makes the follow-up geohash effect a no-op instead of a reset", async () => {
		resolveGeohashMock.mockResolvedValue(NEXT);
		await gridState.refresh();
		getGridMock.mockClear();
		gridState.scrollY = 4000;

		gridState.load(STORED);

		expect(getGridMock).not.toHaveBeenCalled();
		expect(gridState.items.map((item) => item.id)).toEqual([2]);
		expect(gridState.scrollY).toBe(4000);
	});

	it("keeps an in-flight refresh when the published cell reloads the grid", async () => {
		const precise = encodeGeohash({ lat: 52.5200123, lon: 13.4050456 });
		const coarse = coarsenGeohash(precise);
		expect(coarse).not.toBe(precise);
		resolveGeohashMock.mockResolvedValue(precise);
		const pending = Promise.withResolvers<ReturnType<typeof page>>();
		getGridMock.mockReturnValueOnce(pending.promise);
		gridState.scrollY = 4000;

		const refresh = gridState.refresh();
		await vi.waitFor(() =>
			expect(setPreferencesMock).toHaveBeenCalledOnce(),
		);

		expect(setPreferencesMock).toHaveBeenCalledExactlyOnceWith({
			geohash: coarse,
		});
		expect(getGridMock).toHaveBeenCalledOnce();
		expect(getGridMock.mock.calls[0]?.[0]).toMatchObject({
			nearbyGeoHash: coarse,
		});

		gridState.load(coarse);

		expect(getGridMock).toHaveBeenCalledOnce();
		expect(gridState.scrollY).toBe(4000);
		expect(gridState.items.map((item) => item.id)).toEqual([1]);

		pending.resolve(page([7]));
		await refresh;

		expect(getGridMock).toHaveBeenCalledOnce();
		expect(gridState.items.map((item) => item.id)).toEqual([7]);
		expect(gridState.scrollY).toBe(4000);
		expect(gridState.loading).toBe(false);
	});

	it("resolves the location on the launch load, in the same fetch", async () => {
		gridState.reset();
		resolveGeohashMock.mockResolvedValue(NEXT);
		getGridMock.mockResolvedValue(page([2]));

		gridState.load(HOME);
		await settle();

		expect(getGridMock).toHaveBeenCalledTimes(1);
		expect(getGridMock.mock.calls[0]?.[0]).toMatchObject({
			nearbyGeoHash: STORED,
		});
		expect(setPreferencesMock).toHaveBeenCalledExactlyOnceWith({
			geohash: STORED,
		});

		gridState.load(STORED);
		expect(getGridMock).toHaveBeenCalledTimes(1);
	});

	it("keeps a manual pick to a different location disruptive", async () => {
		resolveGeohashMock.mockResolvedValue(NEXT);
		await gridState.refresh();
		getGridMock.mockClear();

		gridState.load("ezs42e44yx96");
		await settle();

		expect(gridState.scrollY).toBe(0);
	});

	it("leaves the grid alone when the resolver keeps the location", async () => {
		await gridState.refresh();

		expect(getGridMock.mock.calls[0]?.[0]).toMatchObject({
			nearbyGeoHash: HOME,
		});
		expect(setPreferencesMock).not.toHaveBeenCalled();
	});

	it("samples with the interactive max age for a manual refresh", async () => {
		resolveGeohashMock.mockClear();

		await gridState.refresh();

		expect(resolveGeohashMock).toHaveBeenLastCalledWith(HOME, {
			background: false,
		});
	});

	it("samples with the background max age while the grid is on screen", async () => {
		resolveGeohashMock.mockClear();
		gridState.viewActive = true;

		await gridState.refresh({ background: true });

		expect(resolveGeohashMock).toHaveBeenLastCalledWith(HOME, {
			background: true,
		});
	});

	it("never touches GPS for a background refresh away from the grid", async () => {
		resolveGeohashMock.mockClear();

		await gridState.refresh({ background: true });

		expect(resolveGeohashMock).not.toHaveBeenCalled();
		expect(getGridMock.mock.calls[0]?.[0]).toMatchObject({
			nearbyGeoHash: HOME,
		});
	});

	it("beats from the stored location when the grid was never opened", async () => {
		gridState.reset();
		storedPreferences.geohash = "u33dc0cpn3hy";
		resolveGeohashMock.mockClear();

		await gridState.refresh({ background: true });

		expect(resolveGeohashMock).not.toHaveBeenCalled();
		expect(getGridMock).toHaveBeenCalledOnce();
		expect(getGridMock.mock.calls[0]?.[0]).toMatchObject({
			nearbyGeoHash: "u33dc0cpn3hy",
		});
	});
});
