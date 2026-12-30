<script module lang="ts">
	let lastColumns: number | null = null;
</script>

<script lang="ts">
	import { page } from "$app/state";
	import { tick } from "svelte";

	import { preferencesSnapshot } from "#lib/app-data/preferences.svelte.ts";
	import ApiErrorDisplay from "#lib/components/feedback/ApiErrorDisplay.svelte";
	import PagingSentinel from "#lib/components/shared/PagingSentinel.svelte";
	import { gridState } from "#lib/grid/grid-state.svelte.ts";
	import { t } from "#lib/i18n/index.ts";
	import {
		fitsInBand,
		focusIsLost,
		visibleBand,
	} from "#lib/platform/reveal-keyboard-focus.ts";
	import {
		gridColumns,
		RovingFocusState,
		type RovingKey,
	} from "#lib/util/roving-focus-state.svelte.ts";
	import { nearestScrollableAncestor } from "#lib/util/scroll.ts";
	import {
		readGridMetrics,
		virtualGrid,
	} from "#lib/util/virtual-grid.svelte.ts";
	import EmptyGrid from "./EmptyGrid.svelte";
	import { revealedGridScrollTop } from "./grid-reveal";
	import GridCellSkeleton from "./GridCellSkeleton.svelte";
	import GridProfileMiniCard from "./GridProfileMiniCard.svelte";

	const PAGE_SKELETONS = 20;

	let { geohash }: { geohash: string } = $props();

	const revealedProfileId = gridState.revealProfileId;

	let gridElement: HTMLElement | null = $state(null);
	let wrapper: HTMLElement | null = null;

	const empty = $derived(gridState.profiles.length === 0);
	const placeholding = $derived(empty && gridState.loading);
	const profileIds = $derived(gridState.profiles.map(({ id }) => id));
	const pendingSkeletons = $derived(
		Math.max(
			gridState.refillSkeletonCount,
			gridState.paging.running ? PAGE_SKELETONS : 0,
		),
	);
	const view = virtualGrid({
		grid: () => gridElement,
		count: () => gridState.profiles.length + pendingSkeletons,
	});
	const visibleProfiles = $derived(
		gridState.profiles.slice(view.startIndex, view.endIndex),
	);
	const visibleSkeletons = $derived(
		Math.max(
			0,
			view.endIndex -
				Math.max(view.startIndex, gridState.profiles.length),
		),
	);
	let columns = $state(lastColumns);
	const cells = $derived([
		...visibleProfiles.map((profile) => ({
			key: `profile-${profile.id}`,
			profile,
			continueRefill: false,
		})),
		...Array.from({ length: visibleSkeletons }, (_, index) => {
			// Put one real continuation control in the neutral band, not a
			// row of fake profile links or a request loop down the old depth.
			const continueRefill =
				gridState.refillSkeletonCount > 0 &&
				index === Math.floor(visibleSkeletons / 2);
			return {
				key: continueRefill ? "refill-action" : `pending-${index}`,
				profile: null,
				continueRefill,
			};
		}),
	]);
	const rows = $derived.by(() => {
		if (columns === null) return [];
		const perRow = columns;
		const firstRow = Math.floor(view.startIndex / perRow);
		return Array.from(
			{ length: Math.ceil(cells.length / perRow) },
			(_, at) => {
				const rowCells = cells.slice(at * perRow, (at + 1) * perRow);
				return {
					index: firstRow + at,
					cells: rowCells,
					hasProfiles: rowCells.some(
						({ profile, continueRefill }) =>
							profile !== null || continueRefill,
					),
				};
			},
		);
	});
	const rowCount = $derived.by(() => {
		if (
			gridState.paging.running ||
			(gridState.nextPage !== 0 && gridState.nextPage !== null)
		)
			return -1;
		return columns === null
			? undefined
			: Math.ceil(gridState.profiles.length / columns);
	});

	function sitsInsideBand(key: RovingKey): boolean {
		const index = profileIds.findIndex((profileId) => profileId === key);
		if (gridElement === null || index < 0) return false;
		const { columns, cellPx, gapPx } = readGridMetrics(gridElement);
		const band = visibleBand(nearestScrollableAncestor(gridElement));
		const top =
			gridElement.getBoundingClientRect().top +
			Math.floor(index / columns) * (cellPx + gapPx);
		return top >= band.top - 0.5 && top + cellPx <= band.bottom + 0.5;
	}

	if (revealedProfileId !== null) gridState.keyboardStop = revealedProfileId;

	export function revealFocused(): void {
		const focused = document.activeElement;
		if (!(focused instanceof HTMLElement) || gridElement === null) return;
		const cell = focused.closest('a[href^="/profile/"]');
		if (!(cell instanceof HTMLElement) || !gridElement.contains(cell))
			return;
		const index = profileIds.findIndex(
			(profileId) =>
				cell.getAttribute("href") === `/profile/${profileId}`,
		);
		const scroller = nearestScrollableAncestor(gridElement);
		if (index < 0 || !(scroller instanceof HTMLElement)) return;
		scroller.scrollTop = revealedGridScrollTop({
			scroller,
			savedTop: scroller.scrollTop,
			index,
		});
	}

	const roving = new RovingFocusState({
		keys: () => profileIds,
		orientation: "grid",
		columns: () => (gridElement === null ? 1 : gridColumns(gridElement)),
		wrap: "rows",
		followScroll: "first-visible",
		restingKey: () => {
			const key = gridState.keyboardStop;
			return key !== null && sitsInsideBand(key) ? key : null;
		},
		pageRows: () => {
			if (gridElement === null) return 1;
			const { cellPx, gapPx } = readGridMetrics(gridElement);
			const band = visibleBand(nearestScrollableAncestor(gridElement));
			const rows = Math.floor(
				(band.bottom - band.top) / (cellPx + gapPx),
			);
			return cellPx > 0 ? Math.max(1, rows) : 1;
		},
		reveal: (index) => {
			const scroller =
				gridElement && nearestScrollableAncestor(gridElement);
			if (!(scroller instanceof HTMLElement)) return;
			scroller.scrollTop = revealedGridScrollTop({
				scroller,
				savedTop: scroller.scrollTop,
				index,
			});
		},
		openerScope: page.url.pathname,
		returnFocusTo: (opener) => revealedProfileId ?? opener,
		emptyFallback: () =>
			wrapper?.querySelector<HTMLElement>('[data-slot="empty"] button') ??
			null,
	});

	async function continueRefill(button: HTMLButtonElement): Promise<void> {
		const paging = gridState.paging;
		if (paging.running) return;
		const query = gridState.currentQuery;
		const keyboard =
			button === document.activeElement &&
			button.matches(":focus-visible");
		const intent = new AbortController();
		const { signal } = intent;
		if (keyboard) {
			document.addEventListener(
				"focusin",
				({ target }) => {
					if (target !== button && !focusIsLost()) intent.abort();
				},
				{ signal },
			);
			document.addEventListener("pointerdown", () => intent.abort(), {
				capture: true,
				signal,
			});
		}
		try {
			await (paging.failure ? paging.retry() : paging.run());
			await tick();
			if (
				!keyboard ||
				signal.aborted ||
				!focusIsLost() ||
				query !== gridState.currentQuery ||
				page.url.pathname !== "/" ||
				!wrapper?.isConnected ||
				wrapper.closest("[inert]")
			)
				return;

			const scroller = nearestScrollableAncestor(wrapper);
			const band = visibleBand(scroller);
			const action = wrapper.querySelector<HTMLButtonElement>(
				'[data-slot="grid-refill-action"]',
			);
			// Keep the question in place if another page is needed. When fresh
			// cards replace it, focus a fully visible card without scrolling.
			const next =
				action && fitsInBand({ element: action, band })
					? action
					: [
							...(gridElement?.querySelectorAll<HTMLAnchorElement>(
								'a[href^="/profile/"]',
							) ?? []),
						].find((element) => fitsInBand({ element, band }));
			(
				next ??
				wrapper.querySelector<HTMLElement>('[data-slot="empty"] button')
			)?.focus({ preventScroll: true });
		} finally {
			intent.abort();
		}
	}

	export function focusFirstCard(): void {
		void roving.focusFirst();
	}

	$effect(() => {
		if (roving.focusWithin && roving.activeKey !== null)
			gridState.keyboardStop = roving.activeKey;
	});

	$effect(() => {
		const grid = gridElement;
		if (grid === null) return;
		const measure = () => {
			const measured = Math.max(1, gridColumns(grid));
			lastColumns = measured;
			columns = measured;
		};
		measure();
		const resize = new ResizeObserver(measure);
		resize.observe(grid);
		return () => resize.disconnect();
	});

	const exploreGeohash = $derived(preferencesSnapshot().exploreGeohash);

	$effect.pre(() => {
		void exploreGeohash;
		gridState.load(geohash);
	});

	$effect(() => gridState.attachView());
</script>

<div
	bind:this={wrapper}
	{@attach roving.container}
	class="relative flex flex-1 flex-col"
>
	{#if empty && !gridState.loading && gridState.error}
		<div class="flex flex-1 p-4">
			<ApiErrorDisplay
				error={gridState.error}
				onRetry={() => gridState.retry()}
				class="m-auto"
			/>
		</div>
	{:else if empty && !gridState.loading && !gridState.paging.running && !gridState.refillSkeletonCount}
		<EmptyGrid />
	{:else}
		<div
			bind:this={gridElement}
			data-slot="grid-cells"
			data-refilling={gridState.refillSkeletonCount > 0 || undefined}
			role={placeholding ? undefined : "grid"}
			aria-label={placeholding
				? undefined
				: t("shell.navBar.tabs.browse")}
			aria-rowcount={placeholding ? undefined : rowCount}
			aria-busy={placeholding || gridState.paging.running || undefined}
			class="photo-grid browse-photo-grid"
			style:padding-top="{view.paddingTopPx}px"
			style:padding-bottom="{view.paddingBottomPx}px"
			data-rows-above={view.hasRowsAbove || undefined}
			data-rows-below={view.hasRowsBelow || undefined}
		>
			{#if placeholding}
				{#each Array.from({ length: PAGE_SKELETONS })}
					<GridCellSkeleton />
				{/each}
			{:else}
				{#each rows as row (row.index)}
					<div
						role={row.hasProfiles ? "row" : undefined}
						aria-rowindex={row.hasProfiles
							? row.index + 1
							: undefined}
						class="row contents"
					>
						{#each row.cells as cell (cell.key)}
							{@const item = cell.profile}
							<div
								role={item === null && !cell.continueRefill
									? undefined
									: "gridcell"}
								class="cell contents"
							>
								{#if cell.continueRefill}
									<button
										type="button"
										data-slot="grid-refill-action"
										class="aspect-square min-w-0 bg-muted p-2 text-center text-xs font-semibold text-foreground outline-offset-[-3px] hover:bg-secondary focus-visible:outline focus-visible:outline-2 aria-disabled:opacity-60"
										aria-disabled={gridState.paging
											.running || undefined}
										onclick={({ currentTarget }) =>
											void continueRefill(currentTarget)}
									>
										{t(
											gridState.paging.running
												? "browse.grid.a11y.loadingMore"
												: gridState.paging.failure
													? "browse.grid.retryRefill"
													: "browse.grid.continueRefill",
										)}
									</button>
								{:else if item === null}
									<GridCellSkeleton aria-hidden="true" />
								{:else if item.type === "rendered"}
									<GridProfileMiniCard
										{@attach roving.item(item.id)}
										id={item.id}
										displayName={item.displayName}
										distance={item.distance}
										unread={item.unread}
										onlineUntil={item.onlineUntil}
										isFavorite={item.isFavorite}
										isVisiting={item.isVisiting}
										hadRecentChat={item.hasChattedInLast24Hrs}
										rightNow={item.rightNow}
										medias={item.profilePhotosHashes?.map(
											(mediaHash) => ({ mediaHash }),
										) ?? []}
									/>
								{:else}
									<GridCellSkeleton
										{@attach roving.item(item.id)}
										role="link"
										aria-disabled="true"
										aria-busy="true"
										aria-label={t(
											"browse.grid.a11y.loadingProfile",
										)}
										onVisible={() => {
											gridState
												.resolveProfile(item.id)
												.catch((error) =>
													console.error(error),
												);
										}}
									/>
								{/if}
							</div>
						{/each}
					</div>
				{/each}
			{/if}
		</div>
	{/if}
	<div role="status" aria-live="polite" aria-atomic="true" class="sr-only">
		{placeholding
			? t("browse.grid.a11y.loadingProfiles")
			: gridState.paging.running
				? t("browse.grid.a11y.loadingMore")
				: gridState.paging.failure
					? t("browse.grid.errors.loadMoreFailed")
					: ""}
	</div>
	{#if gridState.nextPage !== 0 && gridState.nextPage !== null && !gridState.refillSkeletonCount}
		{#if gridState.paging.failure}
			<ApiErrorDisplay
				error={gridState.paging.failure}
				onRetry={() => gridState.paging.retry()}
			/>
		{/if}
		<PagingSentinel
			paging={gridState.paging}
			class="pointer-events-none absolute inset-x-0 bottom-0 h-px"
		/>
	{/if}
</div>

<style>
	.browse-photo-grid {
		gap: 0.25rem;
	}
	.browse-photo-grid :global(.cell > a) {
		border-radius: 0.5rem;
	}
</style>
