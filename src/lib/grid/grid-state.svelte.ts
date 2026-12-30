import { untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import type z from "zod";

import { registerAccountCache } from "#lib/api/account-caches.ts";
import { showErrorToast } from "#lib/api/error-toast.ts";
import {
	genderFilterFlag,
	refreshFeatureFlags,
} from "#lib/api/feature-flags-state.svelte.ts";
import { onProfileViewabilityChange } from "#lib/api/users/profile-viewability.ts";
import { onProfileEdit } from "#lib/api/users/profiles.ts";
import {
	preferencesSnapshot,
	setPreferences,
} from "#lib/app-data/preferences.svelte.ts";
import { t } from "#lib/i18n/index.ts";
import { autoLocation } from "#lib/location/auto-location.ts";
import { coarsenGeohash } from "#lib/model/geohash.ts";
import {
	pendingPresenceIsCurrent,
	showsOnReturn,
	staysOnline,
} from "#lib/presence/presence-gate.ts";
import {
	pushDeeplinkAhead,
	untilPushDeeplinkOpened,
} from "#lib/push/opening-deeplink.ts";
import { Generation } from "#lib/util/generation.ts";
import { reconciler } from "#lib/util/reconcile.ts";
import { SentinelPaging } from "#lib/util/sentinel-paging.svelte.ts";
import type { cascadeV4QuerySchema } from "#lib/model/browse/grid/cascade/query/v4.ts";
import type { RovingKey } from "#lib/util/roving-focus-state.svelte.ts";
import {
	getCachedProfile,
	getGrid,
	type GridProfile,
	patchCachedProfile,
	resolveLazyProfile,
	setCachedProfile,
} from "./grid";
import { dedupeGridProfiles, indexProfilesById } from "./grid-profiles";
import { browseExploreGeohash, buildCascadeQuery } from "./grid-query";
import { GridSearchFiltersState } from "./grid-search-filters-state.svelte";

const PUSH_DEEPLINK_WAIT_MS = 5000;
const GRID_REPLAY_BUDGET_MS = 1500;
const GRID_REPLAY_MAX_PAGES = 4;
const SUPERSEDED_CELL_GRACE_MS = 3000;

function unvisitedCursor(
	page: number | null,
	loadedCursors: ReadonlySet<number>,
): number | null {
	return page && !loadedCursors.has(page) ? page : null;
}

async function replayPage(
	query: Parameters<typeof getGrid>[0],
	deadline: number,
	assertCurrent?: () => void,
): Promise<Awaited<ReturnType<typeof getGrid>> | null> {
	const remaining = deadline - performance.now();
	if (remaining <= 0) return null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			// The first page has already registered this location; a timed-out
			// page must not overwrite the location cache after a later move.
			getGrid(query, { recordLocation: false, assertCurrent }).catch(
				() => null,
			),
			new Promise<null>((resolve) => {
				timer = setTimeout(() => resolve(null), remaining);
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}

class GridState {
	filters = new GridSearchFiltersState({ onQueryChange: () => this.retry() });
	items: GridProfile[] = $state.raw([]);
	readonly profiles: GridProfile[] = $derived(dedupeGridProfiles(this.items));
	nextPage: number | null = $state(0);
	#refillTarget = $state(0);
	readonly refillSkeletonCount = $derived(
		this.nextPage
			? Math.max(0, this.#refillTarget - this.profiles.length)
			: 0,
	);
	readonly paging = new SentinelPaging({
		loadPage: (page) => this.#loadPage(page),
		cursor: () => this.nextPage || null,
	});
	loading = $state(false);
	refreshing = $state(false);
	refreshFailed = $state(false);
	error: Error | null = $state(null);
	viewActive = false;

	get errorMessage(): string | null {
		return this.error?.message ?? null;
	}
	currentQuery: z.infer<typeof cascadeV4QuerySchema> | null = null;
	scrollY = 0;
	revealProfileId: number | null = null;
	keyboardStop: RovingKey | null = null;

	#geohash: string | null = null;
	#exploreGeohash: string | null = null;
	#retargeted: string | null = null;
	// Cells this grid published itself on automatic moves that a newer
	// automatic move has already replaced, and when. Two quick moves can leave
	// LocationGate's effect replaying the older cell after the newer one was
	// adopted; without this that stale reload starts the grid over.
	#supersededCells = new Set<string>();
	#supersededAt = 0;
	#stale = false;
	#profileLookups = new Map<number, symbol>();
	#firstPageIds = new Set<number>();
	#loadedPages = 0;
	#loadedCursors = new SvelteSet<number>();
	#generation = new Generation();
	#startOverListeners = new Set<() => void>();
	#indexById = $derived(indexProfilesById(this.profiles));

	indexInProfiles(profileId: number): number {
		return this.#indexById.get(profileId) ?? -1;
	}

	profileById(profileId: number): GridProfile | null {
		return this.profiles[this.indexInProfiles(profileId)] ?? null;
	}

	consumeReveal(): number | null {
		const profileId = this.revealProfileId;
		this.revealProfileId = null;
		return profileId;
	}

	setFavorite({
		profileId,
		isFavorite,
	}: {
		profileId: number;
		isFavorite: boolean;
	}): void {
		patchCachedProfile({ id: profileId, patch: { isFavorite } });
		if (this.profileById(profileId)?.type !== "rendered") return;
		this.items = this.items.map((item) =>
			item.id === profileId && item.type === "rendered"
				? { ...item, isFavorite }
				: item,
		);
	}

	removeProfile(profileId: number): void {
		if (this.indexInProfiles(profileId) === -1) return;
		this.items = this.items.filter((item) => item.id !== profileId);
	}

	onStartOver(listener: () => void): () => void {
		this.#startOverListeners.add(listener);
		return () => {
			this.#startOverListeners.delete(listener);
		};
	}

	load(
		geohash: string,
		exploreGeohash = untrack(() => preferencesSnapshot().exploreGeohash),
	): void {
		const explore =
			browseExploreGeohash({
				published: geohash,
				explore: exploreGeohash,
			}) ?? null;
		if (
			untrack(
				() =>
					this.#retargeted === geohash &&
					this.#exploreGeohash === explore,
			)
		)
			return;
		if (
			untrack(
				() =>
					this.#supersededCells.has(geohash) &&
					this.#exploreGeohash === explore &&
					this.items.length > 0 &&
					performance.now() - this.#supersededAt <
						SUPERSEDED_CELL_GRACE_MS,
			)
		)
			return;
		this.#supersededCells.clear();
		if (
			untrack(
				() =>
					this.#geohash === geohash &&
					this.#exploreGeohash === explore &&
					this.items.length > 0,
			)
		)
			return;
		this.#geohash = geohash;
		this.#exploreGeohash = explore;
		if (untrack(staysOnline)) {
			this.#startOver(geohash);
			return;
		}
		this.loading = true;
		void this.#startOverUnlessOpeningPush(geohash);
	}

	async #startOverUnlessOpeningPush(geohash: string): Promise<void> {
		const generation = this.#generation.next();
		const ahead = await pushDeeplinkAhead();
		if (ahead) await untilPushDeeplinkOpened({ ms: PUSH_DEEPLINK_WAIT_MS });
		if (this.#generation.isStale(generation) || this.#geohash !== geohash)
			return;
		if (!ahead || this.viewActive) this.#startOver(geohash);
		else this.loading = false;
	}

	retry(): void {
		if (!this.#geohash) return;
		this.#startOver(this.#geohash);
	}

	#startOver(geohash: string): void {
		this.#reset();
		this.scrollY = 0;
		untrack(() => {
			for (const listener of this.#startOverListeners) listener();
		});
		void this.#fetchProfiles(geohash);
	}

	async refreshOrDefer({ attended }: { attended: boolean }): Promise<void> {
		if (
			staysOnline() ||
			(attended && (await showsOnReturn({ viewActive: this.viewActive })))
		)
			return this.refresh({ automatic: true });
		this.#stale = true;
	}

	catchUpOnResume(): Promise<void> {
		return this.#stale
			? this.refreshOrDefer({ attended: true })
			: Promise.resolve();
	}

	attachView(): () => void {
		this.viewActive = true;
		untrack(() => {
			if (this.#stale && !this.loading)
				void this.refresh({ automatic: true });
		});
		return () => {
			this.viewActive = false;
		};
	}

	async refresh({
		background = false,
		automatic = background,
		keepLoadedPages = true,
	}: {
		background?: boolean;
		automatic?: boolean;
		keepLoadedPages?: boolean;
	} = {}): Promise<void> {
		const geohash = this.#geohash ?? preferencesSnapshot().geohash;
		if (!geohash || this.refreshing || (background && this.loading)) return;
		this.#geohash = geohash;
		this.refreshing = true;
		this.refreshFailed = false;
		try {
			await this.#fetchProfiles(geohash, {
				silent: true,
				background,
				automatic,
				sampleLocation: !background || this.viewActive,
				keepLoadedPages,
			});
		} finally {
			this.refreshing = false;
		}
	}

	#reset(): void {
		this.items = [];
		this.#refillTarget = 0;
		this.nextPage = 0;
		this.loading = true;
		this.error = null;
		this.currentQuery = null;
		this.revealProfileId = null;
		this.keyboardStop = null;
		this.#profileLookups.clear();
		this.#firstPageIds.clear();
		this.#loadedPages = 0;
		this.#loadedCursors.clear();
	}

	reset(): void {
		this.#generation.next();
		this.#reset();
		this.#stale = false;
		this.loading = false;
		this.refreshing = false;
		this.refreshFailed = false;
		this.scrollY = 0;
		this.#geohash = null;
		this.#exploreGeohash = null;
		this.#retargeted = null;
		this.#supersededCells.clear();
		this.filters.reset();
	}

	async #loadPage(page: number): Promise<void> {
		const generation = this.#generation.current;
		const query = this.currentQuery;
		if (query === null) return;
		const isCurrent = () =>
			!this.#generation.isStale(generation) &&
			query === this.currentQuery;
		const result = await getGrid({ ...query, pageNumber: page }).catch(
			(error: unknown) => {
				if (isCurrent()) throw error;
				return null;
			},
		);
		if (result === null || !isCurrent()) return;
		// Preserve the first appearance of each tile, but let a richer page
		// resolve a placeholder already on screen.
		this.items = dedupeGridProfiles([...this.items, ...result.items]);
		this.#loadedCursors.add(page);
		this.nextPage = unvisitedCursor(result.nextPage, this.#loadedCursors);
		if (!this.nextPage || this.items.length >= this.#refillTarget)
			this.#refillTarget = 0;
		this.#loadedPages++;
	}

	async resolveProfile(id: number): Promise<void> {
		if (this.#profileLookups.has(id)) return;
		const item = this.items.find((profile) => profile.id === id);
		if (item?.type !== "lazy") return;

		const generation = this.#generation.current;
		const token = Symbol();
		this.#profileLookups.set(id, token);
		const current = () =>
			!this.#generation.isStale(generation) &&
			this.#profileLookups.get(id) === token;
		try {
			const cached = getCachedProfile(id);
			if (cached) {
				const idx = this.items.indexOf(item);
				if (idx !== -1) this.items = this.items.with(idx, cached);
				return;
			}

			const resolved = await resolveLazyProfile(item);
			if (!current()) return;
			const idx = this.items.indexOf(item);
			// A richer page may already have replaced the exact placeholder.
			if (idx === -1) return;
			if (resolved) {
				setCachedProfile(resolved);
				this.items = this.items.with(idx, resolved);
			} else {
				this.removeProfile(id);
			}
		} catch (error) {
			if (!current() || !this.items.includes(item)) return;
			console.error(id, error);
			showErrorToast({
				label: t("browse.grid.errors.loadProfileFailed"),
				error,
			});
		} finally {
			if (this.#profileLookups.get(id) === token)
				this.#profileLookups.delete(id);
		}
	}

	async #withLiveLocation(
		geohash: string,
		background: boolean,
		isCurrent: () => boolean,
	): Promise<string> {
		const resolved = await autoLocation.resolveGeohash(geohash, {
			background,
		});
		if (!isCurrent() || resolved === geohash) return geohash;
		// preferences.data publishes the ~110 m cell. LocationGate reloads
		// the grid with that string, so the retarget has to match it or the
		// reload clears the profiles and drops this fetch.
		const stored = coarsenGeohash(resolved);
		const previous = this.#geohash;
		if (previous && previous !== stored) {
			this.#supersededCells.add(previous);
			this.#supersededAt = performance.now();
		}
		this.#supersededCells.delete(stored);
		this.#geohash = stored;
		this.#retargeted = stored;
		setPreferences({ geohash: stored }).catch((error: unknown) =>
			console.error(error),
		);
		return stored;
	}

	async #fetchProfiles(
		requestedGeohash: string,
		opts?: {
			silent?: boolean;
			background?: boolean;
			automatic?: boolean;
			sampleLocation?: boolean;
			keepLoadedPages?: boolean;
		},
	): Promise<void> {
		const generation = this.#generation.next();
		const presenceCurrent = opts?.background
			? pendingPresenceIsCurrent()
			: undefined;
		const isCurrent = () =>
			!this.#generation.isStale(generation) &&
			(presenceCurrent?.() ?? true);
		const assertCurrent = presenceCurrent
			? () => {
					if (!isCurrent())
						throw new DOMException(
							"Presence refresh cancelled",
							"AbortError",
						);
				}
			: undefined;
		this.#retargeted = null;
		this.#stale = false;
		try {
			await this.filters.ready;
			if (!isCurrent()) return;
			const [geohash] = await Promise.all([
				(opts?.sampleLocation ?? true)
					? this.#withLiveLocation(
							requestedGeohash,
							opts?.background ?? false,
							isCurrent,
						)
					: requestedGeohash,
				this.filters.resolveTagKeys(),
				refreshFeatureFlags(),
			]);
			if (!isCurrent()) return;
			const exploreGeohash =
				browseExploreGeohash({
					published: geohash,
					explore: preferencesSnapshot().exploreGeohash,
				}) ?? null;
			this.#exploreGeohash = exploreGeohash;
			const query = buildCascadeQuery({
				geohash,
				exploreGeohash,
				filters: this.filters.value,
				genderFilterFlag: genderFilterFlag(),
			});
			const result = await (assertCurrent
				? getGrid(query, { assertCurrent })
				: getGrid(query));
			if (!isCurrent()) return;
			const sameLocation =
				this.currentQuery?.nearbyGeoHash === geohash &&
				this.currentQuery?.exploreGeoHash === query.exploreGeoHash;
			const keepPages = opts?.keepLoadedPages && sameLocation;
			const firstPageIds = new Set(result.items.map((item) => item.id));
			let items = result.items;
			let loadedCursors = new SvelteSet<number>();
			let nextPage = unvisitedCursor(result.nextPage, loadedCursors);
			let loadedPages = 1;
			if (keepPages) {
				const laterPages = this.items.filter(
					(item) =>
						!this.#firstPageIds.has(item.id) &&
						!firstPageIds.has(item.id),
				);
				if (laterPages.length > 0) {
					items = [...items, ...laterPages];
					nextPage = this.nextPage;
					loadedPages = this.#loadedPages;
					loadedCursors = new SvelteSet(this.#loadedCursors);
				}
			} else if (opts?.keepLoadedPages && this.scrollY > 0) {
				// Refill the depth already browsed before swapping to the moved
				// grid. A one-page commit would shrink the scroller and clamp it
				// to the top part of the grid. Never mix pages from two locations.
				const targetDepth = Math.min(
					this.#loadedPages,
					GRID_REPLAY_MAX_PAGES,
				);
				const deadline = performance.now() + GRID_REPLAY_BUDGET_MS;
				items = [...items];
				while (loadedPages < targetDepth && nextPage !== null) {
					const page = nextPage;
					const next = await replayPage(
						{ ...query, pageNumber: page },
						deadline,
						assertCurrent,
					);
					// Leave a failed cursor available for normal paging to retry.
					if (next === null) break;
					if (!isCurrent()) return;
					items.push(...next.items);
					loadedCursors.add(page);
					nextPage = unvisitedCursor(next.nextPage, loadedCursors);
					loadedPages++;
				}
			}
			if (!isCurrent()) return;
			this.currentQuery = query;
			this.#profileLookups.clear();
			this.#firstPageIds = firstPageIds;
			this.#loadedPages = loadedPages;
			this.#loadedCursors = loadedCursors;
			const fresh = dedupeGridProfiles(items);
			const depth = sameLocation
				? this.#refillTarget
				: Math.max(this.#refillTarget, this.profiles.length);
			// Keep geometry without retaining identities from the prior cell.
			// Do not pad past a genuinely exhausted list or a deliberate reset.
			this.#refillTarget =
				opts?.keepLoadedPages &&
				this.scrollY > 0 &&
				nextPage &&
				depth > fresh.length
					? depth
					: 0;
			this.items = fresh;
			this.nextPage = nextPage;
			this.paging.rearm();
			this.error = null;
			this.loading = false;
		} catch (err) {
			if (!isCurrent()) return;
			console.error(err);
			this.loading = false;
			if (this.refreshing) this.refreshFailed = true;
			if (opts?.automatic) return;
			if (opts?.silent) {
				showErrorToast({
					label: t("browse.grid.errors.refreshFailed"),
					error: err,
					onRetry: () =>
						void this.refresh({
							keepLoadedPages: opts.keepLoadedPages,
						}),
				});
				return;
			}
			this.error =
				err instanceof Error
					? err
					: new Error("Failed to fetch profiles", { cause: err });
		}
	}
}

export const gridState = new GridState();

registerAccountCache({ reset: () => gridState.reset() });
reconciler.subscribe(
	(cause) => gridState.refreshOrDefer({ attended: cause === "resume" }),
	{ onFoldedResume: () => gridState.catchUpOnResume() },
);
onProfileEdit(({ profileId, patch }) => {
	if (patch.isFavorite === undefined) return;
	gridState.setFavorite({ profileId, isFavorite: patch.isFavorite });
});
onProfileViewabilityChange(({ profileId, viewable }) => {
	if (viewable) void gridState.refreshOrDefer({ attended: false });
	else gridState.removeProfile(profileId);
});
