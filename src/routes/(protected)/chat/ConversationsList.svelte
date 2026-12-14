<script lang="ts">
	import { afterNavigate } from "$app/navigation";
	import { page } from "$app/state";
	import { onDestroy, tick } from "svelte";

	import { getConversations } from "#lib/chat/conversations-context.svelte.ts";
	import ApiErrorDisplay from "#lib/components/feedback/ApiErrorDisplay.svelte";
	import DataRefreshControl from "#lib/components/feedback/DataRefreshControl.svelte";
	import { escapeMeansBack } from "#lib/components/navigation/escape-back.ts";
	import ScrollToTopButton from "#lib/components/shared/ScrollToTopButton.svelte";
	import Skeleton from "#lib/components/ui/skeleton/skeleton.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { dismissOnBackGesture } from "#lib/platform/back-gesture-event.svelte.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { focusIsLost } from "#lib/platform/reveal-keyboard-focus.ts";
	import { below } from "#lib/util/breakpoints.svelte.ts";
	import { leaveDeletedPages } from "#lib/util/deleted-pages.ts";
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
	const SOLE_ROW_CELL =
		'[data-slot="conversation-placeholder"], [data-slot="profile-item-selection-toggle"]';
	const CONVERSATION_LINK = '[data-slot="profile-item-link"]';
	const ROW_CELLS = 'a[href], [data-slot="conversation-actions"]';

	const conversations: ConversationsState = getConversations();
	const mobile = below("split");
	const ios = currentPlatform() === "ios";
	let search = $state("");
	const searchText = $derived(search.trim().toLocaleLowerCase());
	const visibleEntries = $derived(
		!searchText
			? conversations.entries
			: conversations.entries.filter(
					({ data }) =>
						data.name.toLocaleLowerCase().includes(searchText) ||
						data.preview?.text
							?.toLocaleLowerCase()
							.includes(searchText),
				),
	);

	const mountQueue = new MountQueue();

	onDestroy(() => mountQueue.destroy());

	$effect(() => {
		if (!covered) conversations.noteListViewed();
	});

	let container: HTMLDivElement | null = $state(null);

	restoreScrollOnce({ container: () => container, state: conversations });

	function rowCells(row: HTMLElement): HTMLElement[] {
		const sole = row.querySelector<HTMLElement>(SOLE_ROW_CELL);
		if (sole !== null) return [sole];
		return [...row.querySelectorAll<HTMLElement>(ROW_CELLS)].filter(
			(cell) => cell.getClientRects().length > 0,
		);
	}

	const roving = new RovingFocusState({
		keys: () => visibleEntries.map((entry) => entry.data.conversationId),
		orientation: "vertical",
		cells: rowCells,
		primaryCell: (cells) =>
			cells.find((cell) => cell.matches(CONVERSATION_LINK)) ?? cells[0]!,
		restingKey: () => page.params.conversationId ?? null,
	});
	let rows: HTMLDivElement | null = $state(null);

	function rowOf(conversationId: RovingKey): HTMLElement | null {
		return (
			rows?.querySelector<HTMLElement>(
				`[data-conversation-id="${CSS.escape(String(conversationId))}"]`,
			) ?? null
		);
	}

	function focusConversationLink(conversationId: RovingKey) {
		const row = rowOf(conversationId);
		const link =
			row &&
			rowCells(row).find((cell) => cell.matches(CONVERSATION_LINK));
		if (link) link.focus();
		else void roving.focus({ key: conversationId });
	}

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
		conversations.entries.filter((entry) =>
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
			conversations.entries.map((entry) => entry.data.conversationId),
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

	function requestDelete(conversationIds: string[]) {
		deleteIds = conversationIds;
		deleteDialogOpen = true;
	}

	async function confirmDelete() {
		const confirmedFrom = document.activeElement;
		const byKeyboard = confirmedFrom?.matches(":focus-visible") === true;
		const leavesOpenConversation = deleteIds.some(
			(id) => id === page.params.conversationId,
		);
		exitSelection();
		leaveDeletedPages({
			pathnames: deleteIds.map((id) => `/chat/${id}`),
			parent: "/chat",
		});
		const keys = conversations.entries.map(
			(entry) => entry.data.conversationId,
		);
		const conversationIds = deleteIds.filter((id) => keys.includes(id));
		if (conversationIds.length === 0) return;
		const firstDeleted = keys.findIndex((id) =>
			conversationIds.includes(id),
		);
		void conversations.deleteConversations(conversationIds);
		if (!byKeyboard) return;
		await tick();
		const neighbor = conversations.entries.at(
			Math.min(firstDeleted, conversations.entries.length - 1),
		)?.data.conversationId;
		if (neighbor === undefined) return;
		if (leavesOpenConversation) neighborAfterLeavingDeleted = neighbor;
		else if (document.activeElement === confirmedFrom || focusIsLost())
			focusConversationLink(neighbor);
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
		onDelete={() => requestDelete(selection.values())}
		onClose={() => void exitSelectionKeepingFocus()}
	/>
{/if}
<DeleteConversationsDialog
	bind:open={deleteDialogOpen}
	count={deleteIds.length}
	onConfirm={() => void confirmDelete()}
/>

{#snippet filters(inline: boolean)}
	<ConversationsFilters
		filters={conversations.filters}
		onchange={(values) => conversations.setFilters(values)}
		inert={selecting}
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
		{@const showScope =
			searchText &&
			!conversations.loading &&
			(!conversations.error || conversations.entries.length > 0)}
		<header class="px-4 pt-2 pb-2">
			<h1 class="text-2xl leading-tight font-bold tracking-tight">
				{t("shell.navBar.tabs.inbox")}
			</h1>
			<input
				type="search"
				bind:value={search}
				aria-label={t("chat.conversations.searchLoaded")}
				aria-describedby={showScope ? "inbox-search-scope" : undefined}
				placeholder={t("chat.conversations.searchLoaded")}
				class="mt-2 min-h-11 w-full rounded-lg border border-border bg-secondary px-3 text-base outline-none focus-visible:ring-2"
			/>
			{#if showScope}
				<p
					id="inbox-search-scope"
					class="mt-1 text-xs text-muted-foreground"
				>
					{t(
						conversations.nextPage !== null
							? "chat.conversations.searchPartial"
							: "chat.conversations.searchComplete",
						{ count: conversations.entries.length },
					)}
				</p>
			{/if}
		</header>
	{/if}
	{#if ios && !selecting}
		{@render filters(true)}
	{/if}
	<div class="relative flex min-h-0 flex-1 flex-col">
		{#if !ios}
			{@render filters(false)}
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
					"scroll-pt-header-clear-15 pt-header-clear-15":
						!ios && !selecting,
					"scroll-pt-[calc(var(--selection-bar-height)+var(--bar-content-gap))] pt-[calc(var(--selection-bar-height)+var(--bar-content-gap))]":
						selecting,
				},
				className,
			]}
			onscroll={() => (conversations.scrollY = container?.scrollTop ?? 0)}
		>
			{#if conversations.loading}
				{#each Array(8)}
					<Skeleton
						class={[
							"w-full shrink-0",
							{ "h-15": ios, "h-24.5": !ios },
						]}
					/>
				{/each}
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
							{ "reference-rows": ios, "gap-1": !ios },
						]}
						{@attach roving.container}
					>
						{#each visibleEntries as conversation, i (conversation.data.conversationId)}
							{@const conversationId =
								conversation.data.conversationId}
							<div
								data-slot="conversation-row"
								data-conversation-id={conversationId}
								{@attach roving.item(conversationId)}
							>
								<LazyConversation
									{conversation}
									eager={i < EAGER_COUNT}
									queue={mountQueue}
									selection={selecting ? selection : null}
									onEnterSelection={mobile.current
										? () =>
												void enterSelection(
													conversationId,
												)
										: undefined}
									onRequestDelete={() =>
										requestDelete([conversationId])}
								/>
							</div>
						{/each}
					</div>
					{#if searchText && visibleEntries.length === 0}
						<p class="p-4 text-sm text-muted-foreground">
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
			class={{ "bottom-3": ios, "bottom-(--nav-clear)": !ios }}
			onjump={({ keyboardFocused }) => {
				if (keyboardFocused) void roving.focusFirst();
			}}
		/>
	</div>
</div>

<style>
	.reference-rows :global([data-slot="conversation-row"] [data-slot="item"]) {
		border-radius: 0;
		border-width: 0 0 1px;
	}
	.reference-rows :global([data-slot="item-media"]) {
		padding: 0.375rem 0.5rem 0.375rem 0;
	}
	.reference-rows :global([data-slot="avatar"]),
	.reference-rows :global([data-slot="avatar"] > *) {
		width: 2.75rem;
		height: 2.75rem;
	}
	.reference-rows :global([data-slot="profile-item-link"]) {
		padding-block: 0.5rem;
		padding-inline-end: 0.5rem;
	}
</style>
