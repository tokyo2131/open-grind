<script lang="ts">
	import "./conversation-rows.css";
	import { afterNavigate } from "$app/navigation";
	import { page } from "$app/state";
	import { onDestroy, onMount, tick } from "svelte";

	import {
		accountEpoch,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import { matchesConversationSearch } from "#lib/chat/conversation-search.ts";
	import { getConversations } from "#lib/chat/conversations-context.svelte.ts";
	import { LocalHiddenInbox } from "#lib/chat/local-hidden-inbox.svelte.ts";
	import ApiErrorDisplay from "#lib/components/feedback/ApiErrorDisplay.svelte";
	import DataRefreshControl from "#lib/components/feedback/DataRefreshControl.svelte";
	import { escapeMeansBack } from "#lib/components/navigation/escape-back.ts";
	import CollapsingFeedHeader from "#lib/components/shared/CollapsingFeedHeader.svelte";
	import ScrollToTopButton from "#lib/components/shared/ScrollToTopButton.svelte";
	import Skeleton from "#lib/components/ui/skeleton/skeleton.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { dismissOnBackGesture } from "#lib/platform/back-gesture-event.svelte.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { focusIsLost } from "#lib/platform/reveal-keyboard-focus.ts";
	import { below } from "#lib/util/breakpoints.svelte.ts";
	import {
		RovingFocusState,
		type RovingKey,
	} from "#lib/util/roving-focus-state.svelte.ts";
	import { restoreScrollOnce } from "#lib/util/scroll-restore.svelte.ts";
	import { SelectionSet } from "#lib/util/selection.svelte.ts";
	import type { ConversationsState } from "#lib/chat/conversations-state.svelte.ts";
	import ConversationsPagingTail from "./ConversationsPagingTail.svelte";
	import ConversationsSelectionBar from "./ConversationsSelectionBar.svelte";
	import DeleteConversationsDialog from "./DeleteConversationsDialog.svelte";
	import ConversationsFilters from "./filters/ConversationsFilters.svelte";
	import HiddenConversations from "./HiddenConversations.svelte";
	import { confirmInboxDelete } from "./inbox-delete-confirmation";
	import { InboxListView } from "./inbox-list-view.svelte.ts";
	import {
		focusInboxRowLink,
		inboxPrimaryCell,
		inboxRowCells,
		inboxRowFor,
	} from "./inbox-row-focus";
	import InboxSearch from "./InboxSearch.svelte";
	import InboxTabs from "./InboxTabs.svelte";
	import LazyConversation from "./LazyConversation.svelte";
	import { MountQueue } from "./mount-queue";

	let {
		covered = false,
		filtersLocked = false,
		class: className,
	}: {
		covered?: boolean;
		filtersLocked?: boolean;
		class?: import("svelte/elements").ClassValue;
	} = $props();

	const EAGER_COUNT = 10;
	const conversations: ConversationsState = getConversations();
	const account = accountEpoch();
	const mobile = below("split");
	const ios = currentPlatform() === "ios";
	const hidden = new LocalHiddenInbox(conversations.ourProfileId);
	const list = new InboxListView(conversations, hidden);
	onDestroy(
		registerAccountCache({
			reset: () => {
				list.search = "";
				deleteDialogOpen = false;
				deleteIds = [];
				exitSelection();
			},
		}),
	);
	onMount(() => {
		void hidden.load();
	});
	onDestroy(() => hidden.destroy());
	const inboxEntries = $derived(list.inboxEntries);
	const searchText = $derived(list.searchText);
	const visibleEntries = $derived(list.visibleEntries);
	const showSearchScope = $derived(
		!!searchText &&
			!hidden.loading &&
			!hidden.loadError &&
			!conversations.loading &&
			(!conversations.error || conversations.entries.length > 0),
	);

	$effect(() => list.watchSavedSearch());

	const mountQueue = new MountQueue();

	onDestroy(() => mountQueue.destroy());

	$effect(() => {
		if (!covered) conversations.noteListViewed();
	});

	let container: HTMLDivElement | null = $state(null);

	restoreScrollOnce({ container: () => container, state: conversations });

	const roving = new RovingFocusState({
		keys: () => visibleEntries.map((entry) => entry.data.conversationId),
		orientation: "vertical",
		cells: inboxRowCells,
		primaryCell: inboxPrimaryCell,
		restingKey: () => page.params.conversationId ?? null,
	});
	let rows: HTMLDivElement | null = $state(null);
	const rowOf = (key: RovingKey) => inboxRowFor(rows, key);
	const focusConversationLink = (key: RovingKey) =>
		focusInboxRowLink(rowOf(key), () => void roving.focus({ key }));

	const selection = new SelectionSet<string>();
	let selecting = $state(false);
	let deleteDialogOpen = $state(false);
	let deleteIds: string[] = $state([]);
	let neighborAfterLeavingDeleted: string | null = null;

	afterNavigate(({ to }) => {
		const conversationId = neighborAfterLeavingDeleted;
		neighborAfterLeavingDeleted = null;
		if (
			conversationId !== null &&
			to?.url.pathname === "/chat" &&
			focusIsLost()
		)
			focusConversationLink(conversationId);
	});

	async function compensateScroll() {
		if (!container) return;
		const paddingBefore = parseFloat(
			getComputedStyle(container).paddingTop,
		);
		const scrollBefore = container.scrollTop;
		await tick();
		if (!container) return;
		const delta =
			parseFloat(getComputedStyle(container).paddingTop) - paddingBefore;
		if (delta !== 0) {
			container.scrollTop = Math.max(0, scrollBefore + delta);
		}
	}

	const selectedEntries = $derived(
		inboxEntries.filter((entry) =>
			selection.has(entry.data.conversationId),
		),
	);
	const allPinned = $derived(
		selectedEntries.length > 0 &&
			selectedEntries.every((entry) => entry.data.pinned),
	);
	const allMuted = $derived(
		selectedEntries.length > 0 &&
			selectedEntries.every((entry) => entry.data.muted),
	);

	async function enterSelection(conversationId: string) {
		const focused = document.activeElement;
		const byKeyboard =
			focused?.matches(":focus-visible") === true &&
			rowOf(conversationId)?.contains(focused) === true;
		if (!selecting) {
			selecting = true;
			void compensateScroll();
		}
		selection.add(conversationId);
		if (!byKeyboard) return;
		await tick();
		void roving.focus({ key: conversationId });
	}

	function exitSelection() {
		if (selecting) {
			selecting = false;
			void compensateScroll();
		}
		selection.clear();
	}

	$effect(() => {
		if (selecting && (!mobile.current || covered || selection.size === 0)) {
			exitSelection();
		}
	});

	$effect(() => {
		if (!selecting) return;
		const known = new Set(
			inboxEntries.map((entry) => entry.data.conversationId),
		);
		for (const conversationId of selection.values()) {
			if (!known.has(conversationId)) selection.delete(conversationId);
		}
	});

	async function exitSelectionKeepingFocus({
		byKeyboard = document.activeElement?.matches(":focus-visible") === true,
		alongside,
	}: {
		byKeyboard?: boolean;
		alongside?: (conversationIds: string[]) => void;
	} = {}) {
		const conversationId = roving.activeKey;
		const conversationIds = selection.values();
		exitSelection();
		alongside?.(conversationIds);
		if (conversationId === null || !byKeyboard) return;
		await tick();
		if (roving.focusWithin || focusIsLost())
			focusConversationLink(conversationId);
	}

	function exitSelectionOnEscape(event: KeyboardEvent) {
		if (event.key !== "Escape" || !selecting || !escapeMeansBack(event))
			return;
		event.preventDefault();
		void exitSelectionKeepingFocus({ byKeyboard: true });
	}

	dismissOnBackGesture({
		active: () => selecting,
		dismiss: exitSelection,
		layer: "screen",
	});
	dismissOnBackGesture({
		active: () => deleteDialogOpen,
		dismiss: () => {
			deleteDialogOpen = false;
		},
	});

	function pinSelected() {
		const pinned = !allPinned;
		void exitSelectionKeepingFocus({
			alongside: (conversationIds) =>
				void conversations.setPinned({ conversationIds, pinned }),
		});
	}

	function muteSelected() {
		const muted = !allMuted;
		void exitSelectionKeepingFocus({
			alongside: (conversationIds) =>
				void conversations.setMuted({ conversationIds, muted }),
		});
	}

	async function hideEntries(
		entries: readonly ConversationsState["entries"][number][],
	) {
		const byKeyboard =
			document.activeElement?.matches(":focus-visible") === true;
		const labels = entries.map(({ data }) => ({
			id: data.conversationId,
			name: data.name,
		}));
		if (!(await hidden.setHidden(labels, true))) return;
		exitSelection();
		await tick();
		if (byKeyboard && focusIsLost())
			container
				?.querySelector<HTMLElement>(
					'[data-slot="hidden-conversations-trigger"]',
				)
				?.focus();
	}

	function requestDelete(conversationIds: string[]) {
		deleteIds = conversationIds;
		deleteDialogOpen = true;
	}
</script>

<svelte:window onkeydown={exitSelectionOnEscape} />

{#if selecting}
	<ConversationsSelectionBar
		count={selection.size}
		{allPinned}
		{allMuted}
		onPin={pinSelected}
		onMute={muteSelected}
		onHide={hidden.enabled
			? () => void hideEntries(selectedEntries)
			: undefined}
		onDelete={() => requestDelete(selection.values())}
		onClose={() => void exitSelectionKeepingFocus()}
	/>
{/if}
<DeleteConversationsDialog
	bind:open={deleteDialogOpen}
	count={deleteIds.length}
	onConfirm={() =>
		void confirmInboxDelete({
			account,
			requested: deleteIds,
			conversations,
			exitSelection,
			focusRow: focusConversationLink,
			focusAfterLeaving: (id) => (neighborAfterLeavingDeleted = id),
		})}
/>

{#snippet filters(inline: boolean)}
	<ConversationsFilters
		filters={conversations.filters}
		onchange={(values) => conversations.setFilters(values)}
		inert={selecting || covered}
		locked={filtersLocked}
		{inline}
	/>
{/snippet}

<div
	class={[
		"flex h-full min-h-0 w-full min-w-list-rail flex-col",
		{ "pb-[calc(var(--nav-height)+0.375rem)]": ios },
	]}
>
	{#if ios && !selecting}
		<CollapsingFeedHeader scroller={container} pinned={covered}>
			<div class="max-h-[42dvh] overflow-y-auto">
				<header class="px-4 pt-2 pb-2">
					<p
						class="text-ios-large-title leading-tight font-bold tracking-tight"
					>
						{t("shell.navBar.tabs.inbox")}
					</p>
					<InboxTabs bind:view={list.inboxView} />
					<InboxSearch
						bind:search={list.search}
						showScope={showSearchScope}
						partial={conversations.nextPage !== null}
						count={inboxEntries.length}
					/>
					{#if !searchText}
						<div class="flex flex-col">
							<HiddenConversations {hidden} />
						</div>
					{/if}
				</header>
				{@render filters(true)}
			</div>
		</CollapsingFeedHeader>
	{/if}
	{#if !ios && !selecting}
		<div
			class="flex max-h-[42dvh] shrink-0 flex-col overflow-y-auto px-4 pt-2 pb-2"
			inert={covered}
		>
			<InboxTabs bind:view={list.inboxView} />
			<InboxSearch
				bind:search={list.search}
				showScope={showSearchScope}
				partial={conversations.nextPage !== null}
				count={inboxEntries.length}
			/>
			{#if !searchText}<HiddenConversations {hidden} />{/if}
		</div>
	{/if}
	<div class="relative flex min-h-0 flex-1 flex-col">
		{#if !ios}
			<div class={[{ hidden: selecting }]}>
				{@render filters(false)}
			</div>
		{/if}
		{#if !conversations.loading && (conversations.entries.length > 0 || !conversations.error)}
			<DataRefreshControl
				container={covered ? null : container}
				updating={conversations.refreshing}
				failed={conversations.refreshFailed}
				position="top"
				onrefresh={() => void conversations.refresh()}
			/>
		{/if}
		<div
			bind:this={container}
			data-slot="conversations-scroller"
			class={[
				"flex min-h-0 flex-1 scroll-pb-nav-clear-above-safe-area flex-col gap-1 overflow-auto overscroll-contain px-4",
				{
					"scroll-pt-header-clear-17 pt-header-clear-17":
						!ios && !selecting,
					"scroll-pt-[calc(var(--selection-bar-height)+var(--bar-content-gap))] pt-[calc(var(--selection-bar-height)+var(--bar-content-gap))]":
						selecting,
				},
				className,
			]}
			onscroll={() => (conversations.scrollY = container?.scrollTop ?? 0)}
		>
			{#if conversations.loading || hidden.loading}
				{#each Array(8)}
					<Skeleton
						class={[
							"w-full shrink-0",
							{ "h-21": ios, "h-24.5": !ios },
						]}
					/>
				{/each}
			{:else if hidden.loadError}
				<div class="flex flex-1">
					<ApiErrorDisplay
						error={hidden.loadError}
						onRetry={() => void hidden.load()}
						class="m-auto"
					/>
				</div>
			{:else if conversations.error && conversations.entries.length === 0}
				<div class="flex flex-1">
					<ApiErrorDisplay
						error={conversations.error}
						onRetry={() => conversations.retry()}
						class="m-auto"
					/>
				</div>
			{:else}
				<div
					data-refresh-content
					class={[
						"min-h-overscrollable flex shrink-0 flex-col gap-1",
						{ "pb-3": ios, "pb-nav-clear": !ios },
					]}
				>
					<div
						bind:this={rows}
						role="grid"
						aria-label={t("shell.navBar.tabs.inbox")}
						aria-rowcount={conversations.nextPage === null
							? undefined
							: -1}
						class={[
							"flex flex-col empty:hidden",
							{ "ios-conversation-rows": ios, "gap-1": !ios },
						]}
						{@attach roving.container}
					>
						{#each visibleEntries as conversation, i (conversation.data.conversationId)}
							{@const conversationId =
								conversation.data.conversationId}
							{@const savedMessage =
								searchText !== "" &&
								list.savedHits.has(conversationId) &&
								!matchesConversationSearch(
									conversation.data,
									searchText,
								)}
							<div
								data-slot="conversation-row"
								data-conversation-id={conversationId}
								{@attach roving.item(conversationId)}
							>
								<LazyConversation
									{conversation}
									{savedMessage}
									eager={i < EAGER_COUNT}
									queue={mountQueue}
									selection={selecting ? selection : null}
									onEnterSelection={mobile.current
										? () =>
												void enterSelection(
													conversationId,
												)
										: undefined}
									onRequestHide={hidden.enabled
										? () => void hideEntries([conversation])
										: undefined}
									onRequestDelete={() =>
										requestDelete([conversationId])}
								/>
							</div>
						{/each}
					</div>
					{#if !searchText && conversations.entries.length > 0 && inboxEntries.length === 0}
						<p class="p-4 text-sm text-muted-foreground">
							{t("chat.conversations.hidden.emptyInbox")}
						</p>
					{/if}
					{#if !searchText && list.inboxView === "requests" && inboxEntries.length > 0 && visibleEntries.length === 0}
						<p
							role="status"
							class="p-4 text-sm text-muted-foreground"
						>
							{t("chat.conversations.requestsEmpty")}
						</p>
					{/if}
					{#if searchText && visibleEntries.length === 0}
						<p
							role="status"
							class="p-4 text-sm text-muted-foreground"
						>
							{t(
								conversations.nextPage !== null
									? "chat.conversations.noSearchResultsPartial"
									: "chat.conversations.noSearchResults",
							)}
						</p>
					{/if}
					{#if searchText && conversations.nextPage !== null && !conversations.paging.failure}
						<button
							type="button"
							class="min-h-11 self-center rounded-lg px-3 text-sm font-medium text-primary hover:bg-secondary disabled:opacity-60"
							disabled={conversations.paging.running}
							onclick={() => void conversations.paging.run()}
							>{t(
								conversations.paging.running
									? "chat.conversations.a11y.loadingMore"
									: "chat.conversations.searchMore",
							)}</button
						>
					{/if}
					<ConversationsPagingTail
						paging={conversations.paging}
						hasMore={conversations.nextPage !== null}
						listEmpty={conversations.entries.length === 0}
						filtered={conversations.filters.filtered}
						manual={searchText !== ""}
					/>
				</div>
			{/if}
		</div>
		<ScrollToTopButton
			{container}
			class="bottom-nav-clear"
			onjump={({ keyboardFocused }) => {
				if (keyboardFocused) void roving.focusFirst();
			}}
		/>
	</div>
</div>
