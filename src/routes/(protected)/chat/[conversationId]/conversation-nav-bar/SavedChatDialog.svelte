<script lang="ts">
	import ArchiveIcon from "phosphor-svelte/lib/ArchiveIcon";
	import { onDestroy, onMount, untrack } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import {
		type ArchiveText,
		type SnapshotSource,
		type VerifiedSavedSearch,
		visibleSavedSearchRows,
	} from "#lib/chat/saved-chat-history.ts";
	import { Button } from "#lib/components/ui/button/index.ts";
	import * as Dialog from "#lib/components/ui/dialog/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { getMessageJump } from "../messages/jump-to-message";
	import { savedTextNavigation } from "./saved-text-navigation";
	import {
		performSavedTextOperation,
		type SavedTextOperation,
	} from "./saved-text-operations";
	import SavedTextEraseControls from "./SavedTextEraseControls.svelte";
	import {
		canShowSavedTextView,
		watchSavedTextView,
	} from "./watch-saved-text-view";

	let {
		conversationId,
		ourProfileId,
		peerId,
		messages,
		hasEarlier,
		loadingEarlier,
		loadEarlier,
		ready,
	}: {
		conversationId: string;
		ourProfileId: number;
		peerId: number;
		messages: readonly SnapshotSource[];
		hasEarlier: boolean;
		loadingEarlier: boolean;
		loadEarlier: () => Promise<boolean>;
		ready: boolean;
	} = $props();
	const account = accountEpoch();
	const release = registerAccountCache({ reset: close });
	let open = $state(false);
	let consent = $state<boolean | null>(null);
	let busy = $state(false);
	let failed = $state(false);
	let jumpFailed = $state(false);
	let saved = $state(false);
	let earlierLoaded = $state(false);
	let confirming = $state<"all" | "thread" | null>(null);
	let confirmationThread = $state<string | null>(null);
	let threadErased = $state(false);
	let query = $state("");
	let results = $state.raw<VerifiedSavedSearch | null>(null);
	let profileChanged = $state(0);
	let action = 0;
	let openThread: string | null = null;

	const eligible = $derived.by(() => {
		void profileChanged;
		return canShowSavedTextView(
			ready,
			account,
			ourProfileId,
			peerId,
			conversationId,
		);
	});
	const shown = $derived(
		results && visibleSavedSearchRows(results, messages, query),
	);

	const navigation = savedTextNavigation({
		jump: getMessageJump(),
		messages: () => messages,
		canFocus: () => !open && eligible && !document.hidden,
	});

	async function showInChat(row: ArchiveText) {
		const version = action;
		const allowed = () =>
			stillAllowed(version) &&
			shown?.some((entry) => entry.messageId === row.messageId) === true;
		if (busy || !allowed()) return;
		busy = true;
		jumpFailed = false;
		const found = await navigation.show(row, allowed);
		if (!stillAllowed(version)) return;
		busy = false;
		jumpFailed = !found;
		if (found) open = false;
	}

	function close() {
		navigation.clear();
		open = false;
	}

	function beginErase(kind: "thread" | "all") {
		if (busy || !stillAllowed(action) || consent !== true) return;
		results = null;
		confirmationThread = conversationId;
		confirming = kind;
	}

	function clearConfirmation() {
		confirming = null;
		confirmationThread = null;
	}

	function eraseView() {
		navigation.cancel();
		jumpFailed = false;
		action++;
		results = null;
		query = "";
		consent = null;
		clearConfirmation();
		threadErased = false;
		busy = false;
		failed = false;
		saved = false;
		earlierLoaded = false;
	}

	onMount(() =>
		watchSavedTextView({
			peerId: () => peerId,
			onViewability: (viewable) => {
				profileChanged++;
				if (!viewable) close();
			},
			close,
		}),
	);

	onDestroy(() => {
		navigation.clear();
		action++;
		release();
	});

	$effect(() => {
		if (!open || !eligible) {
			openThread = null;
			if (open) close();
			untrack(eraseView);
			return;
		}
		if (openThread !== conversationId) {
			openThread = conversationId;
			untrack(eraseView);
		}
		untrack(() => void perform("status"));
	});

	function stillAllowed(version: number): boolean {
		return (
			version === action &&
			open &&
			eligible &&
			isAccountEpochCurrent(account) &&
			!document.hidden
		);
	}

	async function perform(kind: SavedTextOperation) {
		if (busy || !open || !eligible || !isAccountEpochCurrent(account))
			return;
		if (kind === "earlier" && (!hasEarlier || loadingEarlier || !consent))
			return;
		const target = conversationId;
		if (
			kind === "eraseThread" &&
			(consent !== true ||
				confirming !== "thread" ||
				confirmationThread !== target)
		)
			return;
		if (
			kind === "erase" &&
			(consent !== true ||
				confirming !== "all" ||
				confirmationThread !== target)
		)
			return;
		const version = ++action;
		const allowed = () =>
			stillAllowed(version) && conversationId === target;
		busy = true;
		jumpFailed = false;
		failed = false;
		saved = false;
		earlierLoaded = false;
		threadErased = false;
		if (kind !== "status") results = null;
		try {
			const search = query.trim();
			const result = await performSavedTextOperation({
				kind,
				target,
				peerId,
				messages: () => messages,
				allowed,
				hasConsent: () => consent === true,
				query: () => query.trim(),
				loadEarlier,
			});
			if (!allowed() || !result) return;
			switch (result.kind) {
				case "status":
					consent = result.enabled;
					break;
				case "enable":
				case "erase":
					consent = result.enabled;
					clearConfirmation();
					break;
				case "eraseThread":
					threadErased = result.done;
					failed = !result.done;
					clearConfirmation();
					break;
				case "earlier":
					earlierLoaded = result.done;
					failed = !result.done;
					break;
				case "save":
					saved = result.done;
					failed = !result.done;
					break;
				case "find":
					if (search === query.trim()) results = result.matched;
					break;
			}
		} catch {
			if (allowed()) failed = true;
		} finally {
			if (allowed()) busy = false;
		}
	}
</script>

{#if eligible}
	<Dialog.Root bind:open>
		<Dialog.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					type="button"
					size="icon"
					variant="ghost"
					class="size-11 shrink-0"
					aria-label={t("chat.conversation.savedHistory.title")}
				>
					<ArchiveIcon aria-hidden="true" size={23} />
				</Button>
			{/snippet}
		</Dialog.Trigger>
		<Dialog.Content
			showCloseButton
			onCloseAutoFocus={(event) => navigation.focusAfterClose(event)}
		>
			<Dialog.Header>
				<Dialog.Title
					>{t("chat.conversation.savedHistory.title")}</Dialog.Title
				>
				<Dialog.Description
					>{t(
						"chat.conversation.savedHistory.description",
					)}</Dialog.Description
				>
			</Dialog.Header>
			<Dialog.Body>
				<div class="grid gap-3" aria-busy={busy}>
					{#if failed}
						<p role="status" class="text-sm text-muted-foreground">
							{t("chat.conversation.savedHistory.unavailable")}
						</p>
					{/if}
					{#if consent === false}
						<Button
							type="button"
							disabled={busy}
							onclick={() => void perform("enable")}
							>{t(
								"chat.conversation.savedHistory.enable",
							)}</Button
						>
					{:else if consent === true}
						{#if !confirming || confirmationThread !== conversationId}
							{#if threadErased}
								<p role="status" class="text-sm">
									{t(
										"chat.conversation.savedHistory.erasedThread",
									)}
								</p>
							{/if}
							<Button
								type="button"
								variant="secondary"
								aria-disabled={busy ||
									loadingEarlier ||
									!hasEarlier}
								onclick={() => void perform("earlier")}
								>{t(
									"chat.conversation.savedHistory.loadEarlier",
								)}</Button
							>
							{#if earlierLoaded}
								<p role="status" class="text-sm">
									{t(
										"chat.conversation.savedHistory.earlierLoaded",
									)}
								</p>
							{/if}
							<Button
								type="button"
								disabled={busy}
								onclick={() => void perform("save")}
								>{t(
									"chat.conversation.savedHistory.save",
								)}</Button
							>
							<Button
								type="button"
								variant="secondary"
								disabled={busy}
								onclick={() => void perform("add")}
								>{t(
									"chat.conversation.savedHistory.add",
								)}</Button
							>
							{#if saved}<p role="status" class="text-sm">
									{t(
										"chat.conversation.savedHistory.saveDone",
									)}
								</p>{/if}
							<form
								class="grid gap-2"
								onsubmit={(event) => {
									event.preventDefault();
									void perform("find");
								}}
							>
								<input
									type="search"
									class="min-h-11 rounded-lg border px-3"
									bind:value={query}
									oninput={() => (results = null)}
									aria-label={t(
										"chat.conversation.savedHistory.query",
									)}
									placeholder={t(
										"chat.conversation.savedHistory.query",
									)}
									autocomplete="off"
								/>
								<Button
									type="submit"
									variant="secondary"
									disabled={busy || !query.trim()}
									>{t(
										"chat.conversation.savedHistory.find",
									)}</Button
								>
							</form>
							{#if jumpFailed}
								<p role="status" class="text-sm">
									{t(
										"chat.conversation.savedHistory.jumpFailed",
									)}
								</p>
							{/if}
							{#if shown?.length}
								<ul class="grid gap-2">
									{#each shown as item (item.messageId)}
										<li translate="no">
											<button
												type="button"
												class="min-h-11 w-full rounded-lg bg-muted p-2 text-start text-sm wrap-anywhere disabled:opacity-50"
												disabled={busy}
												aria-label={t(
													"chat.conversation.savedHistory.openMatch",
													{ text: item.text },
												)}
												onclick={() =>
													void showInChat(item)}
												>{item.text}</button
											>
										</li>
									{/each}
								</ul>
							{:else if shown !== null}
								<p
									role="status"
									class="text-sm text-muted-foreground"
								>
									{t("chat.conversation.savedHistory.empty")}
								</p>
							{/if}
						{/if}
						<SavedTextEraseControls
							{busy}
							confirming={confirmationThread === conversationId
								? confirming
								: null}
							onAsk={beginErase}
							onCancel={clearConfirmation}
							onConfirm={() =>
								void perform(
									confirming === "thread"
										? "eraseThread"
										: "erase",
								)}
						/>
					{/if}
				</div>
			</Dialog.Body>
		</Dialog.Content>
	</Dialog.Root>
{/if}
