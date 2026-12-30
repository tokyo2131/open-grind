<script lang="ts">
	import ArrowClockwiseIcon from "phosphor-svelte/lib/ArrowClockwiseIcon";
	import CaretDownIcon from "phosphor-svelte/lib/CaretDownIcon";
	import CaretUpIcon from "phosphor-svelte/lib/CaretUpIcon";
	import MagnifyingGlassIcon from "phosphor-svelte/lib/MagnifyingGlassIcon";
	import XIcon from "phosphor-svelte/lib/XIcon";
	import { onDestroy, tick } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
	} from "#lib/api/account-caches.ts";
	import { t } from "#lib/i18n/index.ts";
	import {
		findTextMatches,
		HistorySearchCursor,
		normaliseForSearch,
		type SearchableMessage,
	} from "../messages/history-search";
	import type { MessageJump } from "../messages/jump-to-message";

	let {
		messages,
		jump,
		hasEarlier = false,
		loadingEarlier = false,
		loadEarlier,
		open = $bindable(false),
	}: {
		/** Newest first, as the conversation state holds them. */
		messages: readonly SearchableMessage[];
		jump: MessageJump | undefined;
		hasEarlier?: boolean;
		loadingEarlier?: boolean;
		loadEarlier?: () => Promise<boolean>;
		open?: boolean;
	} = $props();

	let query = $state("");
	let position = $state(-1);
	let total = $state(0);
	let field: HTMLInputElement | null = $state(null);
	let opener: HTMLButtonElement | null = $state(null);
	const cursor = new HistorySearchCursor();
	let lastNeedle = "";
	let activeJump: AbortController | null = null;
	const owner = accountEpoch();
	let olderRequest = 0;
	let searchingOlder = $state(false);
	let olderFailed = $state(false);
	const olderPage = $derived(
		loadEarlier !== undefined &&
			hasEarlier &&
			query.trim() !== "" &&
			(total === 0 || position === total - 1),
	);

	function jumpWhileEditing(id: string | null) {
		activeJump?.abort();
		activeJump = null;
		if (id === null || !jump) return;
		const controller = new AbortController();
		activeJump = controller;
		void jump(id, { focus: false, signal: controller.signal }).catch(
			() => {},
		);
	}

	onDestroy(() => {
		olderRequest++;
		activeJump?.abort();
	});

	$effect(() => {
		if (!open) return;
		const needle = normaliseForSearch(query);
		const newQuery = needle !== lastNeedle;
		lastNeedle = needle;
		if (newQuery) olderFailed = false;
		const previous = cursor.current;
		cursor.update(findTextMatches(messages, needle), newQuery);
		total = cursor.matches.length;
		position = cursor.index;
		// New queries start at the newest result; loading older pages keeps place.
		if (newQuery || cursor.current !== previous)
			jumpWhileEditing(cursor.current);
	});

	$effect(() => {
		if (open) field?.focus();
	});

	function step(direction: "older" | "newer") {
		const id = direction === "older" ? cursor.older() : cursor.newer();
		position = cursor.index;
		jumpWhileEditing(id);
	}

	async function searchOlder() {
		if (searchingOlder || !isAccountEpochCurrent(owner)) return;
		if (!olderPage) {
			step("older");
			return;
		}
		if (!loadEarlier || loadingEarlier) return;
		const attempt = ++olderRequest;
		const needle = normaliseForSearch(query);
		const current = cursor.current;
		const isCurrent = () =>
			open && attempt === olderRequest && isAccountEpochCurrent(owner);
		searchingOlder = true;
		olderFailed = false;
		let loaded = false;
		try {
			loaded = await loadEarlier();
		} catch {
			// The pager owns the underlying request. Search reports only retry availability.
		}
		await tick();
		if (!isCurrent()) return;
		searchingOlder = false;
		if (needle !== normaliseForSearch(query)) return;
		if (!loaded) {
			olderFailed = hasEarlier;
			return;
		}
		if (
			current !== null &&
			cursor.current === current &&
			cursor.index < cursor.matches.length - 1
		)
			step("older");
	}

	function close() {
		olderRequest++;
		searchingOlder = false;
		olderFailed = false;
		jumpWhileEditing(null);
		open = false;
		query = "";
		lastNeedle = "";
		cursor.update([]);
		position = -1;
		total = 0;
		void tick().then(() => {
			if (!open) opener?.focus();
		});
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key === "Escape") {
			event.preventDefault();
			close();
		} else if (event.key === "Enter") {
			event.preventDefault();
			step(event.shiftKey ? "newer" : "older");
		}
	}

	const status = $derived(
		olderFailed
			? t("chat.conversation.navBar.search.olderRetry")
			: query.trim() === ""
				? t("chat.conversation.navBar.search.loadedOnly")
				: total === 0
					? t("chat.conversation.navBar.search.none")
					: t("chat.conversation.navBar.search.position", {
							current: String(position + 1),
							total: String(total),
						}),
	);
</script>

{#if open}
	<div
		class="flex min-w-0 flex-1 items-center gap-1 pe-2"
		role="search"
		data-testid="conversation-history-search"
	>
		<input
			bind:this={field}
			bind:value={query}
			{onkeydown}
			type="search"
			enterkeyhint="search"
			autocomplete="off"
			aria-label={t("chat.conversation.navBar.search.field")}
			aria-describedby="conversation-history-search-status"
			placeholder={t("chat.conversation.navBar.search.field")}
			class="h-10 min-w-0 flex-1 rounded-full bg-muted px-4 text-base outline-offset-2"
		/>
		<span
			id="conversation-history-search-status"
			class={[
				"text-sm text-muted-foreground tabular-nums",
				{
					"sr-only": query.trim() === "" && !olderFailed,
					"shrink-0": query.trim() !== "" || olderFailed,
				},
			]}
			aria-live="polite">{status}</span
		>
		{#if searchingOlder || olderFailed}
			<span class="sr-only" role="status">
				{t(
					searchingOlder
						? "chat.conversation.navBar.search.olderLoading"
						: "chat.conversation.navBar.search.olderFailed",
				)}
			</span>
		{/if}
		{#if query.trim() !== "" || olderFailed || searchingOlder}
			<button
				type="button"
				class="flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
				aria-label={t(
					olderPage
						? "chat.conversation.navBar.search.olderPage"
						: "chat.conversation.navBar.search.older",
				)}
				aria-busy={searchingOlder}
				aria-disabled={searchingOlder || (olderPage && loadingEarlier)}
				disabled={total === 0 && !olderPage && !searchingOlder}
				onclick={() => void searchOlder()}
			>
				{#if olderFailed}
					<ArrowClockwiseIcon size={22} />
				{:else}
					<CaretUpIcon size={22} />
				{/if}
			</button>
			<button
				type="button"
				class="flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
				aria-label={t("chat.conversation.navBar.search.newer")}
				disabled={total === 0}
				onclick={() => step("newer")}
			>
				<CaretDownIcon size={22} />
			</button>
		{/if}
		<button
			type="button"
			class="flex size-11 shrink-0 items-center justify-center rounded-full"
			aria-label={t("chat.conversation.navBar.search.close")}
			onclick={close}
		>
			<XIcon size={22} />
		</button>
	</div>
{:else}
	<button
		bind:this={opener}
		type="button"
		class="me-2 flex size-11 shrink-0 items-center justify-center rounded-full"
		aria-label={t("chat.conversation.navBar.search.open")}
		aria-expanded="false"
		onclick={() => (open = true)}
	>
		<MagnifyingGlassIcon size={24} />
	</button>
{/if}
