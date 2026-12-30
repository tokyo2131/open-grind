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
		exploreGeohash: null as string | null,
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

import {
	coarsenGeohash,
	decodeGeohash,
	encodeGeohash,
} from "#lib/model/geohash.ts";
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
	storedPreferences.exploreGeohash = null;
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

	it("keeps the paged scroll depth during an automatic move across cells", async () => {
		getGridMock.mockResolvedValueOnce(page([1, 2], { nextPage: 1 }));
		await gridState.refresh();
		getGridMock.mockResolvedValueOnce(page([3, 4], { nextPage: 2 }));
		await gridState.paging.run();
		gridState.scrollY = 300;
		const home = decodeGeohash(HOME);
		const moved = encodeGeohash({ lat: home.lat + 0.002, lon: home.lon });
		const coarse = coarsenGeohash(moved);
		resolveGeohashMock.mockResolvedValue(moved);
		getGridMock.mockClear();
		const pending = Promise.withResolvers<ReturnType<typeof page>>();
		getGridMock
			.mockResolvedValueOnce(page([10, 11], { nextPage: 1 }))
			.mockReturnValueOnce(pending.promise);

		const refresh = gridState.refresh({ automatic: true });
		try {
			await vi.waitFor(() =>
				expect(getGridMock).toHaveBeenCalledTimes(2),
			);
			expect(getGridMock).toHaveBeenLastCalledWith(
				expect.objectContaining({
					nearbyGeoHash: coarse,
					pageNumber: 1,
				}),
				{ recordLocation: false },
			);
			expect(gridState.items.map((item) => item.id)).toEqual([
				1, 2, 3, 4,
			]);
			expect(gridState.scrollY).toBe(300);
		} finally {
			pending.resolve(page([12, 13], { nextPage: 2 }));
			await refresh;
		}
		expect(gridState.items.map((item) => item.id)).toEqual([
			10, 11, 12, 13,
		]);
		expect(gridState.nextPage).toBe(2);
		expect(gridState.scrollY).toBe(300);
	});

	it("never keeps old-location profiles when refilling the depth fails", async () => {
		getGridMock.mockResolvedValueOnce(page([1, 2], { nextPage: 1 }));
		await gridState.refresh();
		getGridMock.mockResolvedValueOnce(page([3, 4], { nextPage: 2 }));
		await gridState.paging.run();
		gridState.scrollY = 300;
		resolveGeohashMock.mockResolvedValue(NEXT);
		getGridMock
			.mockResolvedValueOnce(page([10, 11], { nextPage: 1 }))
			.mockRejectedValueOnce(new Error("temporarily unavailable"));

		await gridState.refresh({ automatic: true });

		expect(gridState.items.map((item) => item.id)).toEqual([10, 11]);
		expect(gridState.nextPage).toBe(1);
		getGridMock.mockResolvedValueOnce(page([12, 13]));
		await gridState.paging.run();
		expect(gridState.items.map((item) => item.id)).toEqual([
			10, 11, 12, 13,
		]);
	});

	it("bounds a stalled replay and ignores its late response", async () => {
		getGridMock.mockResolvedValueOnce(page([1, 2], { nextPage: 1 }));
		await gridState.refresh();
		getGridMock.mockResolvedValueOnce(page([3, 4], { nextPage: 2 }));
		await gridState.paging.run();
		gridState.scrollY = 300;
		resolveGeohashMock.mockResolvedValue(NEXT);
		const pending = Promise.withResolvers<ReturnType<typeof page>>();
		getGridMock
			.mockResolvedValueOnce(page([10, 11], { nextPage: 1 }))
			.mockReturnValueOnce(pending.promise);

		vi.useFakeTimers();
		try {
			const refresh = gridState.refresh({ automatic: true });
			await vi.advanceTimersByTimeAsync(1600);
			await refresh;
			expect(gridState.items.map((item) => item.id)).toEqual([10, 11]);
			expect(gridState.nextPage).toBe(1);
			getGridMock.mockResolvedValueOnce(page([12, 13]));
			await gridState.paging.run();
			pending.resolve(page([99]));
			await vi.advanceTimersByTimeAsync(0);
			expect(gridState.items.map((item) => item.id)).toEqual([
				10, 11, 12, 13,
			]);
		} finally {
			vi.useRealTimers();
		}
	});

	it("caps the refill and leaves the next cursor on a deep grid", async () => {
		getGridMock.mockResolvedValueOnce(page([1], { nextPage: 1 }));
		await gridState.refresh();
		for (let depth = 1; depth <= 6; depth++) {
			getGridMock.mockResolvedValueOnce(
				page([depth + 1], { nextPage: depth + 1 }),
			);
			await gridState.paging.run();
		}
		gridState.scrollY = 300;
		resolveGeohashMock.mockResolvedValue(NEXT);
		getGridMock.mockClear();
		getGridMock.mockImplementation(
			({ pageNumber = 0 }: { pageNumber?: number }) =>
				Promise.resolve(
					page([10 + pageNumber], { nextPage: pageNumber + 1 }),
				),
		);

		await gridState.refresh({ automatic: true });

		expect(getGridMock).toHaveBeenCalledTimes(4);
		expect(gridState.items.map((item) => item.id)).toEqual([
			10, 11, 12, 13,
		]);
		expect(gridState.nextPage).toBe(4);
	});

	it("keeps the deep grid height with neutral cells, then releases them as verified pages arrive", async () => {
		getGridMock.mockResolvedValueOnce(page([1, 2], { nextPage: 1 }));
		await gridState.refresh();
		for (let depth = 1; depth <= 6; depth++) {
			getGridMock.mockResolvedValueOnce(
				page([depth * 2 + 1, depth * 2 + 2], { nextPage: depth + 1 }),
			);
			await gridState.paging.run();
		}
		gridState.scrollY = 850;
		resolveGeohashMock.mockResolvedValue(NEXT);
		getGridMock.mockClear();
		getGridMock.mockImplementation(
			({ pageNumber = 0 }: { pageNumber?: number }) =>
				Promise.resolve(
					page([100 + pageNumber], { nextPage: pageNumber + 1 }),
				),
		);
		await gridState.refresh({ automatic: true });

		expect(getGridMock).toHaveBeenCalledTimes(4);
		expect(gridState.profiles.map(({ id }) => id)).toEqual([
			100, 101, 102, 103,
		]);
		expect(gridState.refillSkeletonCount).toBe(10);
		expect(gridState.scrollY).toBe(850);

		await gridState.paging.run();
		expect(gridState.refillSkeletonCount).toBe(9);
		getGridMock.mockResolvedValueOnce(page([110]));
		await gridState.paging.run();
		expect(gridState.refillSkeletonCount).toBe(0);
		expect(gridState.nextPage).toBeNull();
		expect(gridState.profiles.map(({ id }) => id)).toEqual([
			100, 101, 102, 103, 104, 110,
		]);
	});

	it("drops neutral cells on an intentional grid reset", async () => {
		getGridMock.mockResolvedValueOnce(page([1, 2], { nextPage: 1 }));
		await gridState.refresh();
		getGridMock.mockResolvedValueOnce(page([3, 4], { nextPage: 2 }));
		await gridState.paging.run();
		gridState.scrollY = 500;
		resolveGeohashMock.mockResolvedValue(NEXT);
		getGridMock
			.mockResolvedValueOnce(page([10], { nextPage: 1 }))
			.mockRejectedValueOnce(new Error("refill unavailable"));
		await gridState.refresh({ automatic: true });
		expect(gridState.refillSkeletonCount).toBe(3);
		gridState.reset();
		expect(gridState.refillSkeletonCount).toBe(0);
		expect(gridState.profiles).toEqual([]);
	});

	it("does not re-fetch a used replay cursor when a moved grid continues paging", async () => {
		getGridMock.mockResolvedValueOnce(page([1], { nextPage: 1 }));
		await gridState.refresh();
		getGridMock.mockResolvedValueOnce(page([2], { nextPage: 2 }));
		await gridState.paging.run();
		gridState.scrollY = 300;
		resolveGeohashMock.mockResolvedValue(NEXT);
		getGridMock.mockClear();
		getGridMock.mockResolvedValueOnce(page([10], { nextPage: 1 }));
		getGridMock.mockResolvedValueOnce(page([11], { nextPage: 2 }));
		getGridMock.mockResolvedValueOnce(page([12], { nextPage: 1 }));

		await gridState.refresh({ automatic: true });
		await gridState.paging.run();
		await gridState.paging.run();

		expect(getGridMock).toHaveBeenCalledTimes(3);
		expect(gridState.items.map(({ id }) => id)).toEqual([10, 11, 12]);
		expect(gridState.nextPage).toBeNull();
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

	it("ignores a stale reload of the previous cell after two quick moves", async () => {
		const THIRD = "u33dbfcyegcz";
		expect(coarsenGeohash(THIRD)).not.toBe(STORED);
		resolveGeohashMock.mockResolvedValue(NEXT);
		await gridState.refresh();
		resolveGeohashMock.mockResolvedValue(THIRD);
		getGridMock.mockResolvedValue(page([3]));
		await gridState.refresh();
		getGridMock.mockClear();
		gridState.scrollY = 4000;

		// LocationGate's effect replays the first moved cell late.
		gridState.load(STORED);

		expect(getGridMock).not.toHaveBeenCalled();
		expect(gridState.items.map((item) => item.id)).toEqual([3]);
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

	it("keeps browsing the explore area when GPS moves the published location", async () => {
		const explore = coarsenGeohash(
			encodeGeohash({ lat: 48.8566, lon: 2.3522 }),
		);
		storedPreferences.exploreGeohash = explore;
		resolveGeohashMock.mockResolvedValue(NEXT);

		await gridState.refresh();

		expect(getGridMock.mock.calls[0]?.[0]).toMatchObject({
			nearbyGeoHash: STORED,
			exploreGeoHash: explore,
		});
		expect(setPreferencesMock).toHaveBeenCalledExactlyOnceWith({
			geohash: STORED,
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
