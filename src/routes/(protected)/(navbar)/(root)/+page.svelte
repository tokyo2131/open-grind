<script lang="ts">
	import { beforeNavigate } from "$app/navigation";
	import { flushSync, tick, untrack } from "svelte";

	import DataRefreshControl from "#lib/components/feedback/DataRefreshControl.svelte";
	import LocationGate from "#lib/components/location-chooser/LocationGate.svelte";
	import { registerGhostFixup } from "#lib/components/navigation/stack/screen-root.ts";
	import PageTitle from "#lib/components/shared/PageTitle.svelte";
	import ScrollToTopButton from "#lib/components/shared/ScrollToTopButton.svelte";
	import { gridState } from "#lib/grid/grid-state.svelte.ts";
	import { t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import {
		restoreScrollOnce,
		settleScrollTop,
	} from "#lib/util/scroll-restore.svelte.ts";
	import {
		glidingToTop,
		jumpThenGlideToTop,
		TOP_SLOP_PX,
	} from "#lib/util/scroll.ts";
	import { revealedGridScrollTop, revealInGhostGrid } from "./grid-reveal";
	import Grid from "./Grid.svelte";
	import { nextHeaderDirection } from "./header-direction.ts";
	import TopBar from "./top-bar/TopBar.svelte";

	const ios = currentPlatform() === "ios";
	let gridContainer: HTMLElement | null = $state(null);
	let grid: ReturnType<typeof Grid> | undefined = $state();
	let header: HTMLElement | null = $state(null);
	let headerHidden = $state(
		ios && untrack(() => gridState.scrollY > TOP_SLOP_PX),
	);
	let directionAnchor = Math.max(
		0,
		untrack(() => gridState.scrollY),
	);
	let settleUntil = 0;
	let scrollReady = false;
	let leaving = false;
	let scrollBeforeReady: number | null = null;
	let restoreLanded: number | null = null;
	let writingRestore = false;

	function measureBrowseHeader(main: HTMLElement) {
		if (ios) return;
		let stopped = false;
		let fixed: HTMLElement | null = null;
		const measure = () => {
			if (stopped || !fixed) return;
			const height = Math.max(
				0,
				fixed.getBoundingClientRect().bottom -
					main.getBoundingClientRect().top,
			);
			main.style.setProperty(
				"--browse-header-clearance",
				`calc(${height}px + var(--bar-content-gap))`,
			);
		};
		const observer = new ResizeObserver(measure);
		void tick().then(() => {
			if (stopped) return;
			fixed = main.querySelector("[data-fixed-header]");
			if (fixed) observer.observe(fixed);
			observer.observe(main);
			measure();
		});
		window.addEventListener("resize", measure);
		return () => {
			stopped = true;
			observer.disconnect();
			window.removeEventListener("resize", measure);
			main.style.removeProperty("--browse-header-clearance");
		};
	}

	function onScroll() {
		const scroller = gridContainer;
		if (!scroller || (ios && leaving)) return;
		if (ios && !scrollReady) {
			// The restore write, including a clamp while the grid is still
			// short, is not a new position. Any other scroll is.
			if (
				!writingRestore &&
				(restoreLanded === null ||
					Math.abs(scroller.scrollTop - restoreLanded) > 1)
			)
				scrollBeforeReady = scroller.scrollTop;
			return;
		}
		const top = Math.max(
			0,
			Math.min(
				scroller.scrollTop,
				scroller.scrollHeight - scroller.clientHeight,
			),
		);
		gridState.scrollY = top;
		if (!ios) return;
		const next = nextHeaderDirection({
			state: {
				hidden: headerHidden,
				anchor: directionAnchor,
				settleUntil,
			},
			top,
			maxTop: Math.max(0, scroller.scrollHeight - scroller.clientHeight),
			now: performance.now(),
			gliding: glidingToTop(scroller),
			headerFocused:
				!!header?.contains(document.activeElement) &&
				!!document.activeElement?.matches(":focus-visible"),
		});
		directionAnchor = next.anchor;
		settleUntil = next.settleUntil;
		if (headerHidden !== next.hidden) {
			headerHidden = next.hidden;
			if (!next.hidden) {
				flushSync();
				grid?.revealFocused();
			}
		}
	}

	function returnToTop() {
		if (!gridContainer) return;
		headerHidden = false;
		jumpThenGlideToTop({ element: gridContainer });
	}

	$effect(() => {
		if (!ios) return;
		window.addEventListener("nightgilt-browse-top", returnToTop);
		return () =>
			window.removeEventListener("nightgilt-browse-top", returnToTop);
	});

	// Capture the live position before route teardown can clamp the scroller.
	beforeNavigate((navigation) => {
		if (!ios || navigation.to?.url.pathname === "/" || !gridContainer)
			return;
		if (scrollReady && !leaving)
			gridState.scrollY = gridContainer.scrollTop;
		leaving = true;
	});

	if (ios) {
		$effect(() => {
			const scroller = gridContainer;
			if (!scroller || gridState.loading || gridState.error !== null)
				return;
			const savedTop = untrack(() => gridState.scrollY);
			let cancelled = false;
			let frame = 0;
			let cancelSettle: (() => void) | undefined;
			scrollReady = false;
			scrollBeforeReady = null;
			restoreLanded = null;
			void tick().then(() => {
				if (cancelled) return;
				// Virtual rows and the collapsing header need a layout pass before
				// the browser can accept the saved scroll offset.
				frame = requestAnimationFrame(() => {
					if (cancelled) return;
					const revealId = gridState.consumeReveal();
					const top =
						scrollBeforeReady ??
						(revealId === null
							? savedTop
							: revealedGridScrollTop({
									scroller,
									savedTop,
									index: gridState.indexInProfiles(revealId),
								}));
					writingRestore = true;
					scroller.scrollTop = top;
					restoreLanded = scroller.scrollTop;
					writingRestore = false;
					frame = requestAnimationFrame(() => {
						if (cancelled) return;
						// A scroll that arrived while these frames were pending
						// wins over the saved offset. Settling back to the saved
						// offset would undo it and leave the header expanded.
						const settledTop = scrollBeforeReady ?? top;
						if (Math.abs(scroller.scrollTop - settledTop) > 1) {
							writingRestore = true;
							scroller.scrollTop = settledTop;
							writingRestore = false;
						}
						restoreLanded = scroller.scrollTop;
						directionAnchor = scroller.scrollTop;
						headerHidden = directionAnchor > TOP_SLOP_PX;
						scrollReady = true;
						leaving = false;
						// Keep re-applying the offset for a few frames if the
						// virtual rows are still too short to take it, so a
						// return from a profile never lands clamped near the top.
						cancelSettle = settleScrollTop(scroller, settledTop);
					});
				});
			});
			return () => {
				cancelled = true;
				cancelAnimationFrame(frame);
				cancelSettle?.();
				scrollReady = false;
			};
		});
	} else {
		restoreScrollOnce({
			container: () => gridContainer,
			state: gridState,
			resolveTop: ({ scroller, savedTop }) => {
				const revealId = gridState.consumeReveal();
				if (revealId === null) return savedTop;
				return revealedGridScrollTop({
					scroller,
					savedTop,
					index: gridState.indexInProfiles(revealId),
				});
			},
		});
	}

	$effect(() =>
		registerGhostFixup({
			path: "/",
			fixup: (ghost) => {
				const profileId = gridState.revealProfileId;
				if (profileId === null) return;
				revealInGhostGrid({
					ghost,
					profileId,
					index: gridState.indexInProfiles(profileId),
				});
			},
		}),
	);

	$effect(() =>
		gridState.onStartOver(() => {
			headerHidden = false;
			directionAnchor = 0;
			if (gridContainer) gridContainer.scrollTop = 0;
		}),
	);

	$effect(() => {
		if (!__DEMO__) return;
		const host = window as Window & {
			__nightgiltBrowseRefresh?: () => Promise<void>;
		};
		host.__nightgiltBrowseRefresh = () =>
			gridState.refresh({ automatic: true });
		return () => {
			delete host.__nightgiltBrowseRefresh;
		};
	});
</script>

<PageTitle page={t("shell.navBar.tabs.browse")} />
<LocationGate heading={t("shell.navBar.tabs.browse")}>
	{#snippet children({ geohash })}
		<main
			class={[
				"browse-main screen-nav-host",
				{
					"flex min-h-0 flex-col pb-[calc(var(--content-pb)+0.375rem)]":
						ios,
				},
			]}
			{@attach measureBrowseHeader}
		>
			{#if ios}
				<header
					bind:this={header}
					class={["browse-header", { collapsed: headerHidden }]}
					inert={headerHidden}
					data-slot="browse-header"
				>
					<div class="min-h-0 w-full min-w-0 overflow-clip">
						<TopBar />
					</div>
				</header>
			{:else}
				<TopBar />
			{/if}
			<div class={{ "relative min-h-0 flex-1": ios, contents: !ios }}>
				{#if !gridState.loading && !gridState.error}
					<DataRefreshControl
						container={gridContainer}
						updating={gridState.refreshing}
						failed={gridState.refreshFailed}
						position="top"
						onrefresh={() =>
							void gridState.refresh({ keepLoadedPages: false })}
					/>
				{/if}
				<div
					data-slot="grid-scroller"
					class={[
						"pull-scroller",
						{
							"[overflow-anchor:none]": ios,
							"scroll-pt-(--browse-header-clearance) scroll-pb-nav-clear":
								!ios,
						},
					]}
					bind:this={gridContainer}
					onscroll={onScroll}
				>
					<div
						data-slot="grid-content"
						data-refresh-content
						class={[
							"@container/photo-grid min-h-overscrollable flex flex-col gap-4 px-3",
							{
								"pb-2": ios,
								"pt-(--browse-header-clearance) pb-nav-clear":
									!ios,
							},
						]}
					>
						<Grid bind:this={grid} {geohash} />
					</div>
				</div>
				<ScrollToTopButton
					container={gridContainer}
					class="bottom-nav-clear"
					onjump={({ keyboardFocused }) => {
						if (keyboardFocused) grid?.focusFirstCard();
					}}
				/>
			</div>
		</main>
	{/snippet}
</LocationGate>

<style>
	.browse-main {
		--browse-header-clearance: calc(
			4.25rem + var(--bar-content-gap) + var(--control-growth, 0px)
		);
	}
	.browse-header {
		display: grid;
		grid-template-rows: 1fr;
		flex: none;
		/* Run the bar under the cutouts; TopBar pads its controls clear of them. */
		margin-inline: calc(var(--safe-area-left) * -1)
			calc(var(--safe-area-right) * -1);
		/* Expand in one step so the grid and the header height stay in
		   agreement. A height animation leaves the grid ahead of the
		   header for a frame, and the Browse header check measures both. */
		transition: grid-template-rows 0ms;
	}
	.browse-header.collapsed {
		grid-template-rows: 0fr;
		transition: grid-template-rows 220ms ease-out;
	}
	@media (prefers-reduced-motion: reduce) {
		.browse-header,
		.browse-header.collapsed {
			transition: none;
		}
	}
</style>
