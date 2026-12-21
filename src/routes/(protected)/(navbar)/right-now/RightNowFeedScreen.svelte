<script lang="ts">
	import { tick, untrack } from "svelte";

	import DataRefreshControl from "#lib/components/feedback/DataRefreshControl.svelte";
	import QuickFiltersBar from "#lib/components/filters/QuickFiltersBar.svelte";
	import LocationChange from "#lib/components/location-chooser/LocationChange.svelte";
	import CollapsingFeedHeader from "#lib/components/shared/CollapsingFeedHeader.svelte";
	import ScrollToTopButton from "#lib/components/shared/ScrollToTopButton.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { focusIsLost } from "#lib/platform/reveal-keyboard-focus.ts";
	import { restoreScrollOnce } from "#lib/util/scroll-restore.svelte.ts";
	import { TOP_SLOP_PX } from "#lib/util/scroll.ts";
	import RightNowPostControls from "./post/RightNowPostControls.svelte";
	import { getRightNowFeedState } from "./right-now-feed-state.svelte";
	import { getRightNowPostState } from "./right-now-post-state.svelte";
	import RightNowFeedList from "./RightNowFeedList.svelte";
	import RightNowRequests from "./RightNowRequests.svelte";
	import QuickFilters from "./top-bar/QuickFilters.svelte";

	let { ourProfileId, geohash }: { ourProfileId: number; geohash: string } =
		$props();

	const feed = untrack(() => getRightNowFeedState(ourProfileId));
	const ownPost = untrack(() => getRightNowPostState(ourProfileId));
	const ios = currentPlatform() === "ios";

	let container: HTMLDivElement | null = $state(null);
	let list: ReturnType<typeof RightNowFeedList> | undefined = $state();
	let sheetOpen = $state(false);
	let labeledChip = $state(false);

	$effect(() => feed.attachView());

	$effect(() => feed.followLocation(geohash));

	$effect(() => ownPost.followLocation(geohash));

	$effect.pre(() => {
		if (feed.entries.length === 0) return;
		untrack(() => {
			if (container !== null && container.scrollTop <= TOP_SLOP_PX)
				container.scrollTop = 0;
		});
	});

	restoreScrollOnce({ container: () => container, state: feed });

	$effect(() =>
		feed.onStartOver(() => {
			if (container) container.scrollTop = 0;
		}),
	);

	async function jumpToTop({
		keyboardFocused,
	}: {
		keyboardFocused: boolean;
	}) {
		if (!feed.hasNewPosts) {
			if (keyboardFocused) list?.focusFirstPost();
			return;
		}
		await feed.refresh();
		await tick();
		if (keyboardFocused && focusIsLost()) list?.focusFirstPost();
	}
</script>

{#snippet feedFilters()}
	<QuickFiltersBar inline={ios} contentClass="mx-auto w-full max-w-160">
		<LocationChange />
		<QuickFilters filters={feed.filters} />
		<RightNowRequests
			postId={ownPost.status === "active"
				? (ownPost.post?.id ?? null)
				: null}
		/>
	</QuickFiltersBar>
{/snippet}

<main
	class={[
		"screen-nav-host",
		{ "flex min-h-0 flex-col pb-[calc(var(--content-pb)+0.375rem)]": ios },
	]}
>
	{#if ios}
		<CollapsingFeedHeader scroller={container} pinned={sheetOpen}
			>{@render feedFilters()}</CollapsingFeedHeader
		>
	{:else}
		{@render feedFilters()}
	{/if}
	<div
		class={{
			"relative min-h-0 flex-1 overflow-hidden": ios,
			contents: !ios,
		}}
	>
		{#if !feed.loading && (feed.entries.length > 0 || !feed.error)}
			<DataRefreshControl
				{container}
				updating={feed.refreshing}
				failed={feed.refreshFailed}
				position="top"
				onrefresh={() => void feed.refresh()}
			/>
		{/if}
		<div
			bind:this={container}
			data-slot="right-now-scroller"
			class={[
				"relative pull-scroller [scrollbar-gutter:stable_both-edges]",
				{
					"h-full min-h-0 [overflow-anchor:none]": ios,
					"scroll-pt-header-clear-17 scroll-pb-nav-clear": !ios,
				},
			]}
			onscroll={() => feed.followScroll(container?.scrollTop ?? 0)}
		>
			<div
				data-refresh-content
				class={[
					"mx-auto min-h-overscrollable flex w-full max-w-160 flex-col px-4",
					{
						"pt-1 pb-6": ios,
						"pt-header-clear-17 pb-nav-clear": !ios,
					},
				]}
			>
				<RightNowFeedList
					bind:this={list}
					{feed}
					{ourProfileId}
					ownPostId={ownPost.post?.id ?? null}
					ownPostUnderReview={ownPost.pendingModeration}
					joinable={ownPost.status === "none" &&
						ownPost.freePostsLeft !== 0}
					onedit={ownPost.post === null
						? null
						: () => (sheetOpen = true)}
				/>
			</div>
		</div>
		{#if ios}
			<div
				aria-hidden="true"
				data-slot="right-now-top-fade"
				class="pointer-events-none absolute inset-x-0 top-0 z-1 h-6 bg-linear-to-b from-background via-background/80 to-transparent"
			></div>
			<div
				aria-hidden="true"
				data-slot="right-now-bottom-fade"
				class="pointer-events-none absolute inset-x-0 bottom-0 z-1 h-6 bg-linear-to-t from-background via-background/80 to-transparent"
			></div>
		{/if}
	</div>
	<div
		data-slot="right-now-action-shelf"
		class={{
			"mx-auto flex min-h-12 w-full max-w-160 shrink-0 flex-nowrap items-center justify-between gap-2 border-t border-border/40 px-3 pt-2 pb-1.5":
				ios,
			contents: !ios,
		}}
	>
		<ScrollToTopButton
			{container}
			inline={ios}
			text={feed.hasNewPosts
				? t("browse.rightNow.feed.newPosts")
				: undefined}
			onjump={(jump) => void jumpToTop(jump)}
			bind:labeled={labeledChip}
			class={{ "bottom-nav-clear": !ios }}
		/>
		<RightNowPostControls
			{ownPost}
			inline={ios}
			compact={labeledChip}
			bind:sheetOpen
		/>
	</div>
</main>
