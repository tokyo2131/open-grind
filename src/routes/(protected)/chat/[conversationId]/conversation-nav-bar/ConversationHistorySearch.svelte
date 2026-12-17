<script lang="ts">
	import CaretDownIcon from "phosphor-svelte/lib/CaretDownIcon";
	import CaretUpIcon from "phosphor-svelte/lib/CaretUpIcon";
	import MagnifyingGlassIcon from "phosphor-svelte/lib/MagnifyingGlassIcon";
	import XIcon from "phosphor-svelte/lib/XIcon";

	import { t } from "#lib/i18n/index.ts";
	import type { MessageJump } from "../messages/jump-to-message";
	import {
		findTextMatches,
		HistorySearchCursor,
		type SearchableMessage,
	} from "../messages/history-search";

	let {
		messages,
		jump,
		open = $bindable(false),
	}: {
		/** Newest first, as the conversation state holds them. */
		messages: readonly SearchableMessage[];
		jump: MessageJump | undefined;
		open?: boolean;
	} = $props();

	let query = $state("");
	let position = $state(-1);
	let total = $state(0);
	let field: HTMLInputElement | null = $state(null);
	const cursor = new HistorySearchCursor();

	$effect(() => {
		const matches = findTextMatches(messages, query);
		const previous = cursor.current;
		cursor.update(matches);
		total = cursor.matches.length;
		position = cursor.index;
		// A new query lands on its newest match; loading older pages keeps place.
		if (cursor.current !== null && cursor.current !== previous)
			void jump?.(cursor.current);
	});

	$effect(() => {
		if (open) field?.focus();
	});

	function step(direction: "older" | "newer") {
		const id = direction === "older" ? cursor.older() : cursor.newer();
		position = cursor.index;
		if (id !== null) void jump?.(id);
	}

	function close() {
		open = false;
		query = "";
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
		query.trim() === ""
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
			class="shrink-0 text-sm text-muted-foreground tabular-nums"
			aria-live="polite">{status}</span
		>
		<button
			type="button"
			class="flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
			aria-label={t("chat.conversation.navBar.search.older")}
			disabled={total === 0}
			onclick={() => step("older")}
		>
			<CaretUpIcon size={22} />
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
		type="button"
		class="flex size-11 shrink-0 items-center justify-center rounded-full me-2"
		aria-label={t("chat.conversation.navBar.search.open")}
		aria-expanded="false"
		onclick={() => (open = true)}
	>
		<MagnifyingGlassIcon size={24} />
	</button>
{/if}
