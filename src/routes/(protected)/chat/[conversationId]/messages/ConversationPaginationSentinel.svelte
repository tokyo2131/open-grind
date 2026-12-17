<script lang="ts">
	import { flushSync } from "svelte";

	import { Button } from "#lib/components/ui/button/index.ts";
	import { Spinner } from "#lib/components/ui/spinner/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { observeIntersection } from "#lib/util/observe-intersection.ts";
	import { getConversationState } from "../conversation-state.svelte";

	let { container }: { container: HTMLElement } = $props();

	const conversationState = $derived(getConversationState()());

	let hadPages = $state(false);
	let manualResult = $state<"loaded" | "ended" | "retry" | null>(null);
	let manualPending = $state(false);
	const canLoad = $derived(conversationState.pageKey !== null);
	const working = $derived(manualPending || conversationState.loadingMore);
	$effect(() => {
		if (canLoad) hadPages = true;
	});

	async function loadManually() {
		if (working || !canLoad) return;
		const state = conversationState;
		manualPending = true;
		manualResult = null;
		try {
			const loaded = await loadMore();
			if (conversationState !== state) return;
			manualResult = loaded
				? state.pageKey === null
					? "ended"
					: "loaded"
				: "retry";
		} catch {
			if (conversationState === state) manualResult = "retry";
		} finally {
			manualPending = false;
		}
	}

	export async function loadMore(): Promise<boolean> {
		const state = conversationState;
		const previous = state.pageKey;
		if (!container || state.loadingMore || previous === null) return false;
		await state.loadMore({
			commit: (apply) => {
				if (conversationState === state && container)
					keepReadingPosition({ scroller: container, apply });
				else apply();
			},
		});
		return conversationState === state && state.pageKey !== previous;
	}

	function keepReadingPosition({
		scroller,
		apply,
	}: {
		scroller: HTMLElement;
		apply: () => void;
	}): void {
		const anchor = firstMessageInView(scroller);
		const anchorTop = anchor?.getBoundingClientRect().top;
		apply();
		flushSync();
		if (!anchor?.isConnected || anchorTop === undefined) return;
		const shift = anchor.getBoundingClientRect().top - anchorTop;
		if (shift !== 0) scroller.scrollBy({ top: shift, behavior: "instant" });
	}

	function firstMessageInView(
		scroller: HTMLElement,
	): HTMLElement | undefined {
		const viewTop = scroller.getBoundingClientRect().top;
		return Array.from(
			scroller.querySelectorAll<HTMLElement>('[data-slot="message"]'),
		).find((message) => message.getBoundingClientRect().bottom > viewTop);
	}
</script>

<div class="flex min-h-11 shrink-0 items-center justify-center">
	{#if canLoad || hadPages}
		<Button
			type="button"
			variant="ghost"
			class="min-h-11"
			aria-disabled={!canLoad || working}
			aria-busy={working}
			onclick={() => void loadManually()}
		>
			{#if working}<Spinner aria-hidden="true" />{/if}
			{t(
				canLoad
					? "chat.conversation.historyControl.load"
					: "chat.conversation.historyControl.ended",
			)}
		</Button>
	{/if}
	<span class="sr-only" role="status">
		{#if manualResult}{t(
				`chat.conversation.historyControl.${manualResult}`,
			)}{/if}
	</span>
</div>

{#key conversationState.pageKey}
	<div
		class="h-0"
		data-slot="older-messages-sentinel"
		use:observeIntersection={{
			handle: conversationState.pageKey === null ? undefined : loadMore,
			rootMargin: "400px",
		}}
	></div>
{/key}
