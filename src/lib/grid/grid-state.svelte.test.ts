import { beforeEach, describe, expect, it, vi } from "vitest";

const {
	getGridMock,
	getTagsMock,
	patchCachedProfileMock,
	reconcileHandlers,
	showErrorToastMock,
	resolveGeohashMock,
	resolveLazyProfileMock,
	setPreferencesMock,
	storedPreferences,
} = vi.hoisted(() => ({
	getGridMock: vi.fn(),
	getTagsMock: vi.fn(),
	patchCachedProfileMock: vi.fn(),
	reconcileHandlers: [] as ((cause?: string) => unknown)[],
	resolveGeohashMock: vi.fn(),
	resolveLazyProfileMock: vi.fn(),
	setPreferencesMock: vi.fn(),
	showErrorToastMock: vi.fn(),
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
	patchCachedProfile: patchCachedProfileMock,
	resolveLazyProfile: resolveLazyProfileMock,
	setCachedProfile: vi.fn(),
}));
vi.mock("#lib/api/users/tags.ts", () => ({ getTags: getTagsMock }));
vi.mock("#lib/util/reconcile.ts", () => ({
	reconciler: {
		subscribe: (handler: (cause?: string) => unknown) => {
			reconcileHandlers.push(handler);
			return () => {};
		},
	},
}));
vi.mock("#lib/app-data/preferences.svelte.ts", () => ({
	getPreferences: () => Promise.resolve({}),
	preferencesLoaded: () => storedPreferences.loaded,
	preferencesSnapshot: () => storedPreferences,
	setPreferences: setPreferencesMock,
}));
vi.mock("#lib/api/error-toast.ts", () => ({
	showErrorToast: showErrorToastMock,
}));
vi.mock("#lib/location/auto-location.ts", () => ({
	autoLocation: { resolveGeohash: resolveGeohashMock },
	BACKGROUND_FIX_MAX_AGE_MS: 6 * 60 * 1000,
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import {
	markProfileUnviewable,
	markProfileViewable,
} from "#lib/api/users/profile-viewability.ts";
import { mergeProfileEditIntoCaches } from "#lib/api/users/profiles.ts";
import { defaultFilters } from "#lib/model/browse/grid/filters.ts";
import { coarsenGeohash } from "#lib/model/geohash.ts";
import { gridState } from "./grid-state.svelte";
import { rendered } from "./grid-test-helpers";

const page = (
	ids: number[],
	{ nextPage = null }: { nextPage?: number | null } = {},
) => ({ items: ids.map((id) => ({ id, type: "lazy" })), nextPage });

async function settle() {
	await vi.waitFor(() => expect(getGridMock).toHaveBeenCalled());
	await Promise.resolve();
}

beforeEach(async () => {
	clearAccountCaches();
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
	gridState.load("9q8yyk8ytpxr");
	await settle();
	getGridMock.mockReset();
	getGridMock.mockResolvedValue(page([2]));
});

describe("grid tag keys", () => {
	it("sends tag keys for tag texts saved by an older version", async () => {
		getTagsMock.mockResolvedValue([
			{
				language: "en",
				categoryCollection: [
					{
						text: "Fitness",
						possessiveText: null,
						tags: [{ tagId: 1, key: "gym", text: "Working Out" }],
					},
				],
			},
		]);
		gridState.filters.value = {
			...defaultFilters,
			tagsEnabled: true,
			tags: ["Working Out"],
		};

		gridState.retry();
		await settle();

		expect(getGridMock).toHaveBeenCalledWith(
			expect.objectContaining({ tags: ["gym"] }),
		);
	});
});

describe("grid reconciliation", () => {
	it("subscribes to the reconciler", () => {
		expect(reconcileHandlers).toHaveLength(1);
	});

	it("replaces the grid without emptying it first", async () => {
		const during: number[][] = [];
		getGridMock.mockImplementation(() => {
			during.push(gridState.items.map((item) => item.id));
			return Promise.resolve(page([2]));
		});

		await reconcileHandlers[0]?.();

		expect(during).toEqual([[1]]);
		expect(gridState.items.map((item) => item.id)).toEqual([2]);
		expect(gridState.loading).toBe(false);
	});

	it("keeps the grid without a toast when a reconcile fails", async () => {
		showErrorToastMock.mockClear();
		getGridMock.mockRejectedValueOnce(new Error("offline"));

		await reconcileHandlers[0]?.();

		expect(getGridMock).toHaveBeenCalledOnce();
		expect(showErrorToastMock).not.toHaveBeenCalled();
		expect(gridState.error).toBeNull();
		expect(gridState.items.map((item) => item.id)).toEqual([1]);
	});

	it("does nothing until a location has been loaded", async () => {
		gridState.reset();

		await reconcileHandlers[0]?.();

		expect(getGridMock).not.toHaveBeenCalled();
	});
});

describe("grid blocking", () => {
	it("removes a tile whose profile became unviewable", () => {
		gridState.items = [
			{ type: "lazy", id: 1, unread: 0, isVisiting: false },
			{ type: "lazy", id: 2, unread: 0, isVisiting: false },
		];

		markProfileUnviewable(1);

		expect(gridState.items.map((item) => item.id)).toEqual([2]);
	});

	it("refetches the grid when a profile is unblocked", async () => {
		gridState.items = [
			{ type: "lazy", id: 1, unread: 0, isVisiting: false },
		];

		markProfileViewable(1);
		await settle();

		expect(gridState.items.map((item) => item.id)).toEqual([2]);
	});

	it("leaves the grid alone for a profile it does not hold", () => {
		gridState.items = [
			{ type: "lazy", id: 1, unread: 0, isVisiting: false },
		];

		markProfileUnviewable(3);

		expect(gridState.items.map((item) => item.id)).toEqual([1]);
	});
});

describe("grid favorites", () => {
	const PROFILE_ID = 100001;

	function edit(isFavorite: boolean, profileId = PROFILE_ID) {
		mergeProfileEditIntoCaches({
			cacheProfileId: profileId,
			patch: { isFavorite },
		});
	}

	beforeEach(() => {
		patchCachedProfileMock.mockReset();
	});

	it("follows a favorite added and removed elsewhere, list and cache", () => {
		gridState.items = [rendered({ id: PROFILE_ID })];

		edit(true);

		expect(gridState.items[0]).toMatchObject({ isFavorite: true });
		expect(patchCachedProfileMock).toHaveBeenLastCalledWith({
			id: PROFILE_ID,
			patch: { isFavorite: true },
		});

		edit(false);

		expect(gridState.items[0]).toMatchObject({ isFavorite: false });
		expect(patchCachedProfileMock).toHaveBeenLastCalledWith({
			id: PROFILE_ID,
			patch: { isFavorite: false },
		});
	});

	it("ignores an edit that carries no favorite", () => {
		gridState.items = [rendered({ id: PROFILE_ID })];

		mergeProfileEditIntoCaches({
			cacheProfileId: PROFILE_ID,
			patch: { displayName: "Renamed" },
		});

		expect(patchCachedProfileMock).not.toHaveBeenCalled();
		expect(gridState.items[0]).toMatchObject({ isFavorite: false });
	});

	it("leaves an unresolved tile alone but still patches the cache", () => {
		gridState.items = [
			{ type: "lazy", id: PROFILE_ID, unread: 0, isVisiting: false },
		];

		edit(true);

		expect(gridState.items[0]).toEqual({
			type: "lazy",
			id: PROFILE_ID,
			unread: 0,
			isVisiting: false,
		});
		expect(patchCachedProfileMock).toHaveBeenCalledOnce();
	});
});

describe("shared profile order", () => {
	it("dedupes the items into the order the grid renders", () => {
		gridState.items = [
			{ type: "lazy", id: 1, unread: 0, isVisiting: false },
			rendered({ id: 2 }),
			rendered({ id: 1 }),
			rendered({ id: 2 }),
		];

		expect(gridState.profiles).toEqual([
			rendered({ id: 1 }),
			rendered({ id: 2 }),
		]);
		expect(gridState.indexInProfiles(1)).toBe(0);
		expect(gridState.indexInProfiles(2)).toBe(1);
		expect(gridState.profileById(1)).toEqual(rendered({ id: 1 }));
	});

	it("answers -1 and null for a profile it does not list", () => {
		gridState.items = [rendered({ id: 1 })];

		expect(gridState.indexInProfiles(3)).toBe(-1);
		expect(gridState.profileById(3)).toBeNull();
	});

	it("removes every copy of a repeated profile", () => {
		gridState.items = [
			{ type: "lazy", id: 1, unread: 0, isVisiting: false },
			rendered({ id: 2 }),
			rendered({ id: 1 }),
		];

		gridState.removeProfile(1);

		expect(gridState.profiles).toEqual([rendered({ id: 2 })]);
		expect(gridState.indexInProfiles(1)).toBe(-1);
	});

	it("favorites the copy of a repeated profile that the order shows", () => {
		gridState.items = [
			{ type: "lazy", id: 1, unread: 0, isVisiting: false },
			rendered({ id: 2 }),
			rendered({ id: 1 }),
		];

		gridState.setFavorite({ profileId: 1, isFavorite: true });

		expect(gridState.profileById(1)).toEqual(
			rendered({ id: 1, isFavorite: true }),
		);
		expect(
			gridState.profileById(2),
			"favoriting one profile must not star its neighbors",
		).toEqual(rendered({ id: 2 }));
	});

	it("drops every copy of a repeated profile that cannot be resolved", async () => {
		resolveLazyProfileMock.mockResolvedValueOnce(null);
		gridState.items = [
			{ type: "lazy", id: 1, unread: 0, isVisiting: false },
			rendered({ id: 2 }),
			{ type: "lazy", id: 1, unread: 0, isVisiting: false },
		];

		await gridState.resolveProfile(1);

		expect(gridState.profiles).toEqual([rendered({ id: 2 })]);
	});
	it("ignores an old tile error without releasing the new tile's in-flight lookup", async () => {
		resolveLazyProfileMock.mockReset();
		showErrorToastMock.mockClear();
		const old = Promise.withResolvers<never>();
		const active = Promise.withResolvers<ReturnType<typeof rendered>>();
		resolveLazyProfileMock
			.mockReturnValueOnce(old.promise)
			.mockReturnValueOnce(active.promise);
		const oldLookup = gridState.resolveProfile(1);

		getGridMock.mockResolvedValueOnce(page([1]));
		await gridState.refresh({ keepLoadedPages: false });
		const activeLookup = gridState.resolveProfile(1);
		old.reject(new Error("Previous grid request failed"));
		await oldLookup;

		expect(showErrorToastMock).not.toHaveBeenCalled();
		await gridState.resolveProfile(1);
		expect(resolveLazyProfileMock).toHaveBeenCalledTimes(2);

		active.resolve({
			...rendered({ id: 1 }),
			displayName: "Current profile",
		});
		await activeLookup;
		expect(gridState.profileById(1)).toEqual({
			...rendered({ id: 1 }),
			displayName: "Current profile",
		});
	});

	it("keeps a newly rendered tile if a lookup for its old placeholder comes back empty", async () => {
		resolveLazyProfileMock.mockReset();
		const pending = Promise.withResolvers<null>();
		resolveLazyProfileMock.mockReturnValueOnce(pending.promise);
		const lookup = gridState.resolveProfile(1);
		gridState.items = [
			{ ...rendered({ id: 1 }), displayName: "Current profile" },
		];

		pending.resolve(null);
		await lookup;

		expect(gridState.profileById(1)).toEqual({
			...rendered({ id: 1 }),
			displayName: "Current profile",
		});
	});
});

describe("reveal on return", () => {
	it("hands the revealed profile out once", () => {
		gridState.revealProfileId = 1;

		expect(gridState.consumeReveal()).toBe(1);
		expect(gridState.consumeReveal()).toBeNull();
		expect(gridState.revealProfileId).toBeNull();
	});

	it("forgets the revealed profile when the grid is retried", async () => {
		gridState.revealProfileId = 1;

		gridState.retry();
		await settle();

		expect(gridState.consumeReveal()).toBeNull();
	});

	it("forgets the revealed profile and the keyboard stop when the grid is reset", () => {
		gridState.revealProfileId = 1;
		gridState.keyboardStop = 1;

		gridState.reset();

		expect(gridState.consumeReveal()).toBeNull();
		expect(gridState.keyboardStop).toBeNull();
	});
});

describe("fetch races", () => {
	const NEXT = "u33dc0cpn3hy";

	function deferred<T>() {
		let resolve!: (value: T) => void;
		const promise = new Promise<T>((r) => {
			resolve = r;
		});
		return { promise, resolve };
	}

	it("a superseded fetch never persists or retargets its late fix", async () => {
		resolveGeohashMock.mockClear();
		const slowFix = deferred<string>();
		resolveGeohashMock.mockReturnValueOnce(slowFix.promise);
		const stale = gridState.refresh();
		await vi.waitFor(() => expect(resolveGeohashMock).toHaveBeenCalled());

		gridState.retry();
		await settle();

		slowFix.resolve(NEXT);
		await stale;

		expect(setPreferencesMock).not.toHaveBeenCalled();
		for (const call of getGridMock.mock.calls) {
			expect(call[0]).toMatchObject({ nearbyGeoHash: "9q8yyk8ytpxr" });
		}
	});

	it("a fix landing after sign-out cannot resurrect the old account", async () => {
		resolveGeohashMock.mockClear();
		const slowFix = deferred<string>();
		resolveGeohashMock.mockReturnValueOnce(slowFix.promise);
		const stale = gridState.refresh();
		await vi.waitFor(() => expect(resolveGeohashMock).toHaveBeenCalled());

		gridState.reset();
		slowFix.resolve(NEXT);
		await stale;

		expect(setPreferencesMock).not.toHaveBeenCalled();
		await reconcileHandlers[0]?.();
		expect(getGridMock).not.toHaveBeenCalled();
	});

	it("a pending page cannot append onto a retargeted grid", async () => {
		getGridMock.mockResolvedValueOnce({
			items: [{ id: 1, type: "lazy" }],
			nextPage: 2,
		});
		gridState.retry();
		await settle();
		getGridMock.mockReset();

		const slowFix = deferred<string>();
		resolveGeohashMock.mockReturnValueOnce(slowFix.promise);
		const refreshed = gridState.refresh();

		const slowPage = deferred<{ items: unknown[]; nextPage: null }>();
		getGridMock.mockReturnValueOnce(slowPage.promise);
		const paged = gridState.paging.run();

		getGridMock.mockResolvedValueOnce(page([2]));
		slowFix.resolve(NEXT);
		await refreshed;

		slowPage.resolve({ items: [{ id: 9, type: "lazy" }], nextPage: null });
		await paged;

		expect(gridState.items.map((item) => item.id)).toEqual([2]);
	});

	it("heartbeat failures stay silent; a pull-to-refresh failure does not", async () => {
		getGridMock.mockRejectedValue(new Error("offline"));
		await gridState.refresh({ background: true });
		expect(showErrorToastMock).not.toHaveBeenCalled();

		await gridState.refresh();
		expect(showErrorToastMock).toHaveBeenCalledTimes(1);
	});

	it("remembers that its latest refresh failed, heartbeat or pull, until the next one lands", async () => {
		expect(gridState.refreshFailed).toBe(false);

		getGridMock.mockRejectedValueOnce(new Error("offline"));
		await gridState.refresh({ background: true });
		expect(gridState.refreshFailed).toBe(true);

		getGridMock.mockRejectedValueOnce(new Error("offline"));
		await gridState.refresh();
		expect(gridState.refreshFailed).toBe(true);

		await gridState.refresh();
		expect(gridState.refreshFailed).toBe(false);
	});
});

describe("loaded pages", () => {
	const NEXT = "u33dc0cpn3hy";

	beforeEach(async () => {
		getGridMock.mockResolvedValueOnce(page([1, 2, 3], { nextPage: 1 }));
		gridState.retry();
		await settle();
		getGridMock.mockResolvedValueOnce(page([4, 5, 6], { nextPage: 2 }));
		await gridState.paging.run();
		getGridMock.mockResolvedValueOnce(page([7, 8, 9], { nextPage: 3 }));
		await gridState.paging.run();
		getGridMock.mockReset();
	});

	it("keeps pages past the first through a heartbeat beat", async () => {
		getGridMock.mockResolvedValue(page([1, 2, 3], { nextPage: 1 }));

		await gridState.refresh({ background: true });

		expect(gridState.items.map((item) => item.id)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8, 9,
		]);
		expect(gridState.nextPage).toBe(3);
		expect(getGridMock).toHaveBeenCalledOnce();
	});

	it("keeps them through a reconcile too", async () => {
		getGridMock.mockResolvedValue(page([1, 2, 3], { nextPage: 1 }));

		await reconcileHandlers[0]?.();

		expect(gridState.items.map((item) => item.id)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8, 9,
		]);
		expect(gridState.nextPage).toBe(3);
		expect(getGridMock).toHaveBeenCalledOnce();
	});

	it("lets the first page drop and reorder profiles, without duplicating", async () => {
		getGridMock.mockResolvedValue(page([3, 10, 7], { nextPage: 1 }));

		await gridState.refresh({ background: true });

		expect(gridState.items.map((item) => item.id)).toEqual([
			3, 10, 7, 4, 5, 6, 8, 9,
		]);
	});

	it("keeps the shared order in step with a re-head", async () => {
		getGridMock.mockResolvedValue(page([3, 10, 7], { nextPage: 1 }));

		await gridState.refresh({ background: true });

		expect(gridState.profiles.map((profile) => profile.id)).toEqual([
			3, 10, 7, 4, 5, 6, 8, 9,
		]);
		expect(gridState.indexInProfiles(10)).toBe(1);
		expect(gridState.indexInProfiles(8)).toBe(6);
		expect(gridState.indexInProfiles(1)).toBe(-1);
		expect(gridState.profileById(1)).toBeNull();
	});

	it("keeps the revealed profile through a background re-head", async () => {
		gridState.revealProfileId = 8;
		getGridMock.mockResolvedValue(page([3, 10, 7], { nextPage: 1 }));

		await gridState.refresh({ background: true });

		expect(gridState.consumeReveal()).toBe(8);
	});

	it("keeps the shared order in step with a removed profile", () => {
		gridState.removeProfile(5);

		expect(gridState.profiles.map((profile) => profile.id)).toEqual([
			1, 2, 3, 4, 6, 7, 8, 9,
		]);
		expect(gridState.indexInProfiles(5)).toBe(-1);
		expect(gridState.indexInProfiles(6)).toBe(4);
	});

	it("keeps the shared order in step with an appended page", async () => {
		getGridMock.mockResolvedValue(page([10, 11], { nextPage: 4 }));

		await gridState.paging.run();

		expect(gridState.profiles).toHaveLength(11);
		expect(gridState.indexInProfiles(11)).toBe(10);
		expect(gridState.profileById(11)).toEqual({ id: 11, type: "lazy" });
	});

	it("starts the grid over for a pull-to-refresh", async () => {
		getGridMock.mockResolvedValue(page([1, 2, 3], { nextPage: 1 }));

		await gridState.refresh({ keepLoadedPages: false });

		expect(gridState.items.map((item) => item.id)).toEqual([1, 2, 3]);
		expect(gridState.nextPage).toBe(1);
	});

	it("starts the grid over when a beat retargets the location", async () => {
		resolveGeohashMock.mockResolvedValue(NEXT);
		gridState.viewActive = true;
		getGridMock.mockResolvedValue(page([10, 11], { nextPage: 1 }));

		await gridState.refresh({ background: true });

		expect(gridState.items.map((item) => item.id)).toEqual([10, 11]);
		expect(gridState.nextPage).toBe(1);
	});

	it("keeps a removed tile out of the kept pages", async () => {
		gridState.removeProfile(5);
		getGridMock.mockResolvedValue(page([1, 2, 3], { nextPage: 1 }));

		await gridState.refresh({ background: true });

		expect(gridState.items.map((item) => item.id)).toEqual([
			1, 2, 3, 4, 6, 7, 8, 9,
		]);
		expect(getGridMock).toHaveBeenCalledOnce();
	});

	it("stops paging once the shrunken grid runs out", async () => {
		getGridMock.mockResolvedValue(page([1, 2, 3], { nextPage: 1 }));
		await gridState.refresh({ background: true });

		getGridMock.mockResolvedValue(page([]));
		await gridState.paging.run();

		expect(getGridMock).toHaveBeenLastCalledWith(
			expect.objectContaining({ pageNumber: 3 }),
		);
		expect(gridState.nextPage).toBeNull();
		expect(gridState.items.map((item) => item.id)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8, 9,
		]);
	});

	it("skips profiles the next page repeats after a kept refresh", async () => {
		getGridMock.mockResolvedValue(page([1, 2, 3], { nextPage: 1 }));
		await gridState.refresh({ background: true });

		getGridMock.mockResolvedValue(page([8, 10, 2, 11], { nextPage: 4 }));
		await gridState.paging.run();

		expect(gridState.items.map((item) => item.id)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
		]);
		expect(gridState.nextPage).toBe(4);
	});

	it("retries a failed refresh the way it was made", async () => {
		showErrorToastMock.mockClear();
		getGridMock.mockRejectedValueOnce(new Error("offline"));

		await gridState.refresh();

		const { onRetry } = showErrorToastMock.mock.calls[0]![0] as {
			onRetry: () => void;
		};
		getGridMock.mockResolvedValue(page([3, 1, 2], { nextPage: 1 }));
		onRetry();

		await vi.waitFor(() =>
			expect(gridState.items.map((item) => item.id)).toEqual([
				3, 1, 2, 4, 5, 6, 7, 8, 9,
			]),
		);
		expect(gridState.nextPage).toBe(3);
		expect(getGridMock).toHaveBeenCalledTimes(2);
	});
});

describe("explore browsing", () => {
	it("reloads the grid for a browse area and leaves the published location", async () => {
		const explore = "u09tvw0gcf6v";
		storedPreferences.exploreGeohash = explore;
		getGridMock.mockClear();
		getGridMock.mockResolvedValue(page([9]));

		gridState.load("9q8yyk8ytpxr");
		await settle();

		expect(getGridMock).toHaveBeenCalledWith(
			expect.objectContaining({
				nearbyGeoHash: "9q8yyk8ytpxr",
				exploreGeoHash: coarsenGeohash(explore),
			}),
		);
		expect(setPreferencesMock).not.toHaveBeenCalled();
	});
});
