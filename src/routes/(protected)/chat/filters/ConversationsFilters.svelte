<script lang="ts">
	import StarIcon from "phosphor-svelte/lib/StarIcon";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import QuickFilterButton from "#lib/components/filters/QuickFilterButton.svelte";
	import QuickFilterToggle from "#lib/components/filters/QuickFilterToggle.svelte";
	import ProgressiveBlur from "#lib/components/shared/ProgressiveBlur.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { RovingFocusState } from "#lib/util/roving-focus-state.svelte.ts";
	import { topChrome } from "#lib/util/screen-chrome.svelte.ts";
	import type { ConversationFilters } from "#lib/chat/conversation-filters.svelte.ts";
	import type { ConversationFilterValues } from "#lib/model/messaging/conversation-filters.ts";
	import DistanceQuickFilter from "./DistanceQuickFilter.svelte";
	import PositionQuickFilter from "./PositionQuickFilter.svelte";

	let {
		filters,
		onchange,
		inert = false,
		locked = false,
		inline = false,
	}: {
		filters: ConversationFilters;
		onchange: (values: Partial<ConversationFilterValues>) => void;
		inert?: boolean;
		locked?: boolean;
		inline?: boolean;
	} = $props();

	const CHIPS = [
		"favorites",
		"unread",
		"online",
		"rightNow",
		"chemistry",
		"distance",
		"position",
	] as const;

	const chips = new RovingFocusState({
		keys: () => CHIPS,
		orientation: "horizontal",
		wrap: "loop",
	});

	const values = $derived(filters.value);

	let open = $state({ distance: false, position: false });
	type QuickSheet = "distance" | "position";
	let sheet = $state.raw<{
		kind: QuickSheet;
		owner: ConversationFilters;
	} | null>(null);
	const account = accountEpoch();
	let accountCurrent = $state(true);

	function canEdit() {
		return (
			accountCurrent &&
			!inert &&
			!locked &&
			isAccountEpochCurrent(account)
		);
	}

	function discardSheets() {
		sheet = null;
		open.distance = false;
		open.position = false;
	}

	$effect.pre(() => {
		if (!canEdit() || (sheet !== null && sheet.owner !== filters))
			discardSheets();
	});

	$effect(() =>
		registerAccountCache({
			reset: () => {
				accountCurrent = false;
				discardSheets();
			},
		}),
	);

	function openSheet(kind: QuickSheet) {
		if (!canEdit() || open.distance || open.position) return;
		sheet = { kind, owner: filters };
		open[kind] = true;
	}

	function change(values: Partial<ConversationFilterValues>) {
		if (canEdit()) onchange(values);
	}

	function applySheet(
		kind: QuickSheet,
		values: Partial<ConversationFilterValues>,
	) {
		if (!canEdit() || sheet?.kind !== kind || sheet.owner !== filters)
			return;
		sheet = null;
		onchange(values);
	}
</script>

{#snippet toolbar()}
	<div
		role="toolbar"
		aria-label={t("chat.filters.a11y.toolbar")}
		data-scroll-intent="x"
		class={[
			"conversation-filter-toolbar flex pb-2",
			{
				"inbox-filters min-w-0 flex-nowrap gap-1 overflow-x-auto overscroll-x-contain px-4":
					inline,
				"scrollbar-thin gap-0.5 overflow-x-auto px-4 pt-4": !inline,
			},
		]}
		inert={locked || !accountCurrent}
		{@attach chips.container}
	>
		<div class={{ contents: inline, "flex w-fit items-center": !inline }}>
			<QuickFilterToggle
				aria-label={t("chat.filters.a11y.favoritesOnly")}
				bind:pressed={
					() => values.favorites, (favorites) => change({ favorites })
				}
				{@attach chips.item("favorites")}
			>
				<StarIcon weight={values.favorites ? "fill" : "bold"} />
			</QuickFilterToggle>
		</div>
		<div class={{ contents: inline, "flex w-fit items-center": !inline }}>
			<QuickFilterToggle
				bind:pressed={
					() => values.unread, (unread) => change({ unread })
				}
				{@attach chips.item("unread")}
			>
				{t("chat.filters.unread")}
			</QuickFilterToggle>
			<QuickFilterToggle
				bind:pressed={
					() => values.online, (online) => change({ online })
				}
				{@attach chips.item("online")}
			>
				{t("common.filters.online")}
			</QuickFilterToggle>
			<QuickFilterToggle
				bind:pressed={
					() => values.rightNow, (rightNow) => change({ rightNow })
				}
				{@attach chips.item("rightNow")}
			>
				{t("common.filters.rightNow")}
			</QuickFilterToggle>
			<QuickFilterToggle
				bind:pressed={
					() => values.chemistry, (chemistry) => change({ chemistry })
				}
				{@attach chips.item("chemistry")}
			>
				{t("chat.filters.chemistry")}
			</QuickFilterToggle>
		</div>
		<QuickFilterButton
			active={values.distanceMetres !== null}
			drawerOpen={open.distance}
			onclick={() => openSheet("distance")}
			{@attach chips.item("distance")}
		>
			{t("common.filters.distance.label")}
		</QuickFilterButton>
		<QuickFilterButton
			active={values.positions.length > 0}
			drawerOpen={open.position}
			onclick={() => openSheet("position")}
			{@attach chips.item("position")}
		>
			{t("common.filters.position.label")}
		</QuickFilterButton>
	</div>
{/snippet}

{#if inline}
	<div class="min-w-0 shrink-0" {inert}>{@render toolbar()}</div>
{:else}
	<ProgressiveBlur
		direction="topToBottom"
		data-fixed-header
		class="absolute inset-x-0 top-0 z-10"
		bgClass="bg-linear-to-b from-background to-transparent"
		{inert}
		{@attach !inert && topChrome}
	>
		{@render toolbar()}
	</ProgressiveBlur>
{/if}

<DistanceQuickFilter
	bind:open={open.distance}
	distanceMetres={values.distanceMetres}
	onapply={(distanceMetres) => applySheet("distance", { distanceMetres })}
/>
<PositionQuickFilter
	bind:open={open.position}
	positions={values.positions}
	onapply={(positions) => applySheet("position", { positions })}
/>

<style>
	/* Avoid interpolating stale fill colours when appearance loads or a drawer
	   applies. The toggles (Favourites, Unread, Online, Right Now) render
	   data-slot="toggle", the drawer chips data-slot="button"; both need it or
	   the two kinds of chip animate and fill differently side by side. */
	.conversation-filter-toolbar :global(button[data-slot="button"]),
	.conversation-filter-toolbar :global(button[data-slot="toggle"]) {
		transition-property:
			color, border-color, box-shadow, opacity, transform, translate;
	}
	/* Keep the idle fill stable when the pointer moves to the drawer. */
	.conversation-filter-toolbar
		:global(button[data-slot="button"]:not([data-active])),
	.conversation-filter-toolbar
		:global(button[data-slot="toggle"]:not([data-state="on"])) {
		background-color: var(--secondary);
	}
	.conversation-filter-toolbar :global(button[data-active="true"]),
	.conversation-filter-toolbar :global(button[data-state="on"]) {
		background-color: var(--inbox-selected-fill, #fff);
		color: var(--popover);
	}
	.inbox-filters {
		scrollbar-width: none;
	}
	.inbox-filters::-webkit-scrollbar {
		display: none;
	}
	.inbox-filters :global(button) {
		flex-shrink: 0;
		min-width: 2.75rem;
		border-radius: 0.625rem;
		padding-inline: 0.625rem;
		white-space: nowrap;
		font-size: 0.875rem;
	}
</style>
