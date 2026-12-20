<script lang="ts" module>
	type ConversationMessagesProps = {
		composerHeight: number;
		lockHintShowing: boolean;
		olderHistoryTarget?: HTMLDivElement | null;
	};
</script>

<script lang="ts">
	import { onDestroy, tick, untrack } from "svelte";
	import { SvelteSet } from "svelte/reactivity";
	import type { Attachment } from "svelte/attachments";

	import DataRefreshControl from "#lib/components/feedback/DataRefreshControl.svelte";
	import { edgeGap } from "#lib/components/feedback/refresh/scroll-geometry.ts";
	import { holdScreenLanding } from "#lib/components/navigation/stack/screen-root.ts";
	import { keyboardDragDismiss } from "#lib/platform/keyboard-drag-dismiss.ts";
	import { isMobilePlatform } from "#lib/platform/os.ts";
	import { answerStatusBarTaps } from "#lib/platform/status-bar-tap.ts";
	import { preferredScrollBehavior } from "#lib/util/reduced-motion.ts";
	import {
		followInsertionsAbove,
		jumpThenGlideToTop,
	} from "#lib/util/scroll.ts";
	import { getConversationState } from "../conversation-state.svelte";
	import {
		watchChatContent,
		watchChatViewport,
	} from "./chat-resize-observers";
	import ConversationError from "./ConversationError.svelte";
	import ConversationPaginationSentinel from "./ConversationPaginationSentinel.svelte";
	import MessageAnnouncements from "./MessageAnnouncements.svelte";
	import MessagesList from "./MessagesList.svelte";
	import MessagesListSkeleton from "./MessagesListSkeleton.svelte";
	import ScrollToBottomButton from "./ScrollToBottomButton.svelte";

	let {
		composerHeight,
		lockHintShowing,
		olderHistoryTarget = null,
	}: ConversationMessagesProps = $props();

	const conversationState = $derived(getConversationState()());
	const mobile = isMobilePlatform();

	let container: HTMLDivElement | null = $state(null);
	let refreshControl: DataRefreshControl | undefined = $state();
	let pager = $state<ReturnType<typeof ConversationPaginationSentinel>>();

	export function loadEarlier(): Promise<boolean> {
		return pager?.loadMore() ?? Promise.resolve(false);
	}

	const releaseLanding = holdScreenLanding();
	onDestroy(releaseLanding);

	const FLOOR_SLOP_PX = 16;

	let atFloor = $state(true);
	let restingFloorDistance = 0;
	let readerScrollTop = 0;
	let ownScrollTop: number | null = null;
	// Seen-ness is tracked by message identity, never by comparing timestamps:
	// merges adopt server timestamps for messages already on screen, and a
	// watermark would re-count them as new.
	const seenMessageIds = new SvelteSet<string>();

	$effect(markMessagesSeenAtFloor);

	function markMessagesSeenAtFloor(): void {
		if (!atFloor) return;
		// the conversation-switch clear() must retrigger this refill, in
		// whichever order the two effects run
		void seenMessageIds.size;
		const messages = conversationState.messages;
		untrack(() => {
			for (const message of messages)
				seenMessageIds.add(message.messageId);
		});
	}

	function floorDistance() {
		if (!container) return 0;
		return (
			container.scrollHeight -
			container.clientHeight -
			container.scrollTop
		);
	}

	function reachedFloor() {
		return edgeGap(floorDistance()) <= 0;
	}

	let scrollingToRest = false;
	let scrollingToRestTimer: ReturnType<typeof setTimeout> | null = null;

	async function scrollToRest(behavior: ScrollBehavior) {
		await tick();
		atFloor = true;
		restingFloorDistance = 0;
		if (behavior === "smooth") {
			scrollingToRest = true;
			if (scrollingToRestTimer !== null)
				clearTimeout(scrollingToRestTimer);
			scrollingToRestTimer = setTimeout(endScrollingToRest, 1500);
		}
		refreshControl?.scrollToRest(behavior);
		if (reachedFloor()) endScrollingToRest();
	}

	function endScrollingToRest() {
		scrollingToRest = false;
		if (scrollingToRestTimer !== null) {
			clearTimeout(scrollingToRestTimer);
			scrollingToRestTimer = null;
		}
	}

	function scrollToOldestLoaded(scroller: HTMLElement): void {
		endScrollingToRest();
		const oldest = scroller.querySelector<HTMLElement>(
			'[data-slot="message"]',
		);
		jumpThenGlideToTop({
			element: scroller,
			landing: oldest
				? followInsertionsAbove({ scroller, anchor: oldest })
				: undefined,
		});
	}

	const scrollsToOldestOnStatusBarTap: Attachment<HTMLElement> = (scroller) =>
		answerStatusBarTaps({
			scroller,
			scrollToTop: () => scrollToOldestLoaded(scroller),
		});

	function onContainerScroll() {
		if (!readerScrolled()) return;
		ownScrollTop = null;
		if (scrollingToRest) {
			if (reachedFloor()) endScrollingToRest();
			return;
		}
		recordRestingPlace();
	}

	function onContainerScrollEnd() {
		endScrollingToRest();
		if (readerScrolled()) recordRestingPlace();
	}

	function recordRestingPlace(scrollTop = container?.scrollTop ?? 0): void {
		readerScrollTop = scrollTop;
		restingFloorDistance = floorDistance();
		atFloor = restingFloorDistance <= FLOOR_SLOP_PX;
	}

	$effect(stopSmoothScrollOnGesture);

	function stopSmoothScrollOnGesture() {
		const el = container;
		if (!el) return;
		el.addEventListener("wheel", endScrollingToRest, { passive: true });
		el.addEventListener("touchstart", endScrollingToRest, {
			passive: true,
		});
		return () => {
			el.removeEventListener("wheel", endScrollingToRest);
			el.removeEventListener("touchstart", endScrollingToRest);
		};
	}

	let scrollDone = false;
	let lastFirstId = "";

	$effect(resetForNewConversation);

	function resetForNewConversation(): void {
		void conversationState.conversationId;
		untrack(() => {
			scrollDone = false;
			lastFirstId = "";
			atFloor = true;
			restingFloorDistance = 0;
			readerScrollTop = 0;
			ownScrollTop = null;
			seenMessageIds.clear();
			endScrollingToRest();
		});
	}

	$effect(scrollToRestWhenLoaded);

	function scrollToRestWhenLoaded(): void {
		if (!conversationState.loading && !scrollDone && container) {
			scrollDone = true;
			void scrollToRest("instant").finally(releaseLanding);
		}
	}

	$effect(followNewMessages);

	function followNewMessages(): void {
		const firstMessage = conversationState.messages.at(0);
		const firstId = firstMessage?.messageId ?? "";
		if (
			scrollDone &&
			firstMessage &&
			firstId &&
			firstId !== lastFirstId &&
			lastFirstId !== ""
		) {
			if (
				firstMessage.senderId === conversationState.ourProfileId ||
				untrack(() => atFloor)
			) {
				void scrollToRest(preferredScrollBehavior());
			}
		}
		lastFirstId = firstId;
	}

	function keepBottomEdge({
		scroller,
		heightChange,
	}: {
		scroller: HTMLElement;
		heightChange: number;
	}): void {
		const intended = readerScrollTop - heightChange;
		scroller.scrollTop = intended;
		ownScrollTop = scroller.scrollTop;
		recordRestingPlace(intended);
	}

	function holdFloor(el: HTMLElement): void {
		if (scrollingToRest) refreshControl?.scrollToRest("smooth");
		else if (edgeGap(restingFloorDistance) === 0)
			el.scrollTop = el.scrollHeight;
		else
			el.scrollTop =
				el.scrollHeight - el.clientHeight - restingFloorDistance;
	}

	let viewport: ReturnType<typeof watchChatViewport> | undefined;

	// Neither browser clamping before resize notification nor the
	// correction's own scroll event represents the reader moving.
	function readerScrolled(): boolean {
		return !viewport?.pending() && container?.scrollTop !== ownScrollTop;
	}

	$effect(() => {
		const el = container;
		if (!el) return;
		const observer = watchChatViewport(el, (heightChange) => {
			if (atFloor || scrollingToRest) holdFloor(el);
			else keepBottomEdge({ scroller: el, heightChange });
		});
		viewport = observer;
		return () => {
			observer.disconnect();
			viewport = undefined;
		};
	});

	let content: HTMLDivElement | null = $state(null);

	// Keep the newest message visible as media or related content loads.
	$effect(() => {
		const el = container;
		const body = content;
		if (!el || !body) return;
		return watchChatContent(body, () => {
			if (!scrollDone || !(atFloor || scrollingToRest)) return;
			holdFloor(el);
			ownScrollTop = el.scrollTop;
		});
	});

	$effect(keepFloorOnComposerResize);

	let lastComposerHeight: number | null = null;

	// The composer changes the scroller's padding, not its viewport. Desktop
	// readers keep their existing scroll position when only the composer grows.
	// Mobile composition or a real height change still anchors at the lower edge.
	function keepFloorOnComposerResize(): void {
		const height = composerHeight;
		const el = container;
		if (!el) return;
		untrack(() => {
			const change =
				lastComposerHeight === null ? 0 : height - lastComposerHeight;
			lastComposerHeight = height;
			if (atFloor || scrollingToRest) holdFloor(el);
			else {
				const viewportChange = viewport?.takeChange() ?? 0;
				if (viewportChange !== 0 || (mobile && change !== 0))
					keepBottomEdge({
						scroller: el,
						heightChange: viewportChange - change,
					});
				else recordRestingPlace();
			}
		});
	}
</script>

<div class="relative flex min-h-0 max-w-full flex-1 flex-col">
	<div
		data-slot="messages-scroller"
		class="flex min-h-0 max-w-full flex-1 scroll-pt-[calc(var(--chat-header-height)+--spacing(1))] scroll-pb-(--composer-clearance) flex-col gap-1 overflow-auto overscroll-contain p-2 pt-[calc(var(--chat-header-height)+--spacing(1))] pb-(--composer-clearance) *:first:mt-auto"
		bind:this={container}
		style:overflow-anchor="none"
		style:--composer-clearance="calc({composerHeight}px + var(--spacing) *
		3)"
		onscroll={onContainerScroll}
		onscrollend={onContainerScrollEnd}
		{@attach keyboardDragDismiss}
		{@attach scrollsToOldestOnStatusBarTap}
	>
		{#if conversationState.loading}
			{#key `${conversationState.ourProfileId}:${conversationState.conversationId}`}
				<MessagesListSkeleton />
			{/key}
		{:else if conversationState.error}
			<ConversationError />
		{:else}
			<div
				bind:this={content}
				data-refresh-content
				class="min-h-overscrollable flex shrink-0 flex-col justify-end gap-1"
			>
				{#key `${conversationState.ourProfileId}:${conversationState.conversationId}`}
					<ConversationPaginationSentinel
						bind:this={pager}
						{container}
						manualTarget={olderHistoryTarget}
					/>
					<MessagesList {seenMessageIds} />
				{/key}
			</div>
		{/if}
	</div>
	{#if !conversationState.loading && (conversationState.messages.length > 0 || !conversationState.error)}
		<DataRefreshControl
			bind:this={refreshControl}
			{container}
			updating={conversationState.refreshing}
			failed={conversationState.refreshFailed}
			anchorOffset={composerHeight}
			hintOffset={8}
			position="bottom"
			onrefresh={() => void conversationState.refresh()}
			oninsetchange={() => {
				if (scrollingToRest) refreshControl?.scrollToRest("smooth");
			}}
		/>
		{#key conversationState.conversationId}
			<MessageAnnouncements />
		{/key}
		<div class="contents" style:--composer-height="{composerHeight}px">
			{#if !atFloor && !lockHintShowing}
				<ScrollToBottomButton
					{seenMessageIds}
					onclick={() => void scrollToRest(preferredScrollBehavior())}
				/>
			{/if}
		</div>
	{/if}
</div>
