<script lang="ts">
	import { goto } from "$app/navigation";
	import { onDestroy, onMount } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import { appLifecycle } from "#lib/api/app-lifecycle.svelte.ts";
	import {
		isProfileViewable,
		onProfileViewabilityChange,
	} from "#lib/api/users/profile-viewability.ts";
	import {
		downloadInboxHistory,
		HISTORY_BATCH,
		type HistoryMatch,
		type HistoryMode,
		type HistoryThread,
	} from "#lib/chat/inbox-history-scope.ts";
	import { savedChatHistory } from "#lib/chat/saved-chat-history.ts";
	import { Button } from "#lib/components/ui/button/index.ts";
	import * as Dialog from "#lib/components/ui/dialog/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { appLockCanShowContent } from "#lib/platform/app-lock.svelte.ts";
	import { looksLikeIos } from "#lib/platform/os.ts";

	let {
		threads,
		owner,
		ready,
		hasMore,
	}: {
		threads: readonly HistoryThread[];
		owner: number;
		ready: boolean;
		hasMore: boolean;
	} = $props();
	const account = accountEpoch();
	let open = $state(false);
	let query = $state("");
	let mode = $state<HistoryMode>("current");
	let consent = $state(false);
	let busy = $state(false);
	let progress = $state(0);
	let offset = $state(0);
	let captured = $state.raw<readonly HistoryThread[]>([]);
	let matches = $state.raw<HistoryMatch[]>([]);
	let searched = $state(false);
	let failures = $state(0);
	let partial = $state(false);
	let failed = $state(false);
	let prepared = $state("");
	let confirming = $state(false);
	let saving = $state(false);
	let saveConfirm = $state(false);
	let savedCount = $state<number | null>(null);
	let saveOffset = $state(0);
	let action = 0;
	let alive = true;
	const id = $props.id();
	const eligible = $derived(
		ready &&
			owner > 0 &&
			appLockCanShowContent() &&
			appLifecycle.active &&
			isAccountEpochCurrent(account),
	);
	const shown = $derived(matches.filter((row) => allowedThread(row.thread)));
	function allowedThread(thread: HistoryThread) {
		return (
			eligible &&
			open &&
			alive &&
			!document.hidden &&
			isProfileViewable(thread.peerId) &&
			threads.some(
				(item) =>
					item.id === thread.id && item.peerId === thread.peerId,
			)
		);
	}
	function reset() {
		clearResults();
		query = "";
		mode = "current";
		consent = false;
		savedCount = null;
		saveOffset = 0;
	}
	function close() {
		open = false;
		reset();
	}
	function clearResults() {
		saving = false;
		saveConfirm = false;
		action++;
		busy = false;
		matches = [];
		captured = [];
		offset = 0;
		progress = 0;
		searched = false;
		failed = false;
		partial = false;
		failures = 0;
		prepared = "";
		confirming = false;
	}
	function actionScope() {
		const version = ++action;
		const ownerId = owner;
		return () =>
			alive &&
			open &&
			eligible &&
			version === action &&
			ownerId === owner &&
			!document.hidden;
	}
	onMount(() => {
		const release = registerAccountCache({ reset: close });
		const view = onProfileViewabilityChange(({ viewable }) => {
			if (!viewable && open) close();
		});
		const hide = () => {
			if (document.hidden) close();
		};
		document.addEventListener("visibilitychange", hide);
		window.addEventListener("pagehide", close);
		return () => {
			release();
			view();
			document.removeEventListener("visibilitychange", hide);
			window.removeEventListener("pagehide", close);
		};
	});
	onDestroy(() => {
		alive = false;
		close();
	});
	$effect(() => {
		if (open && !eligible) close();
	});
	$effect(() => {
		if (open && matches.length !== shown.length) close();
	});
	async function begin(next: boolean) {
		if (!eligible || !open || busy || !query.trim()) return;
		if (!next) {
			captured = threads.filter(allowedThread);
			offset = 0;
		}
		if (!captured.length) return;
		const current = actionScope();
		busy = true;
		progress = 0;
		matches = [];
		prepared = "";
		confirming = false;
		failed = false;
		searched = false;
		failures = 0;
		partial = false;
		try {
			if (mode === "saved" && !(await savedChatHistory.consent()))
				throw new Error("Saved texts disabled");
			const { scanInboxHistory } =
				await import("#lib/chat/inbox-history.ts");
			if (!current()) return;
			const result = await scanInboxHistory({
				threads: captured.slice(offset, offset + HISTORY_BATCH),
				mode,
				query,
				allowed: (thread) => current() && allowedThread(thread),
				progress: (count) => {
					if (current()) progress = count;
				},
			});
			if (!current()) return;
			if (mode === "saved" && !(await savedChatHistory.consent()))
				throw new Error("Saved texts disabled");
			if (!current()) return;
			matches = result.matches;
			failures = result.failed;
			partial = result.partial;
			searched = true;
			offset += progress;
		} catch {
			if (current()) failed = true;
		} finally {
			if (current()) busy = false;
		}
	}
	async function openSearch() {
		if (!eligible || open) return;
		reset();
		open = true;
		if (looksLikeIos()) {
			const version = action;
			try {
				const enabled = await savedChatHistory.consent();
				if (open && alive && version === action) consent = enabled;
			} catch {
				/* Current history still works. */
			}
		}
	}
	async function prepareExport() {
		if (!confirming || !open || !eligible || busy || !shown.length) return;
		const source = shown;
		const ownerId = owner;
		const current = actionScope();
		busy = true;
		confirming = false;
		prepared = "";
		failed = false;
		try {
			if (mode === "saved" && !(await savedChatHistory.consent()))
				throw new Error();
			const { exportOwnInboxMatches } =
				await import("#lib/chat/inbox-history.ts");
			if (!current()) return;
			const rows = await exportOwnInboxMatches(
				source,
				ownerId,
				(thread) => current() && allowedThread(thread),
			);
			if (!current()) return;
			if (mode === "saved" && !(await savedChatHistory.consent()))
				throw new Error();
			if (current() && source.every((row) => allowedThread(row.thread)))
				prepared = JSON.stringify(
					{
						format: "nightgilt-own-messages",
						version: 1,
						messages: rows,
					},
					null,
					2,
				);
		} catch {
			if (current()) failed = true;
		} finally {
			if (current()) busy = false;
		}
	}

	async function saveRecent() {
		if (!eligible || !open || busy || !consent || !saveConfirm) return;
		const current = actionScope();
		busy = true;
		saving = true;
		saveConfirm = false;
		failed = false;
		progress = 0;
		matches = [];
		prepared = "";
		searched = false;
		try {
			if (!(await savedChatHistory.consent()) || !current()) return;
			const { saveInboxHistoryBatch } =
				await import("#lib/chat/inbox-history.ts");
			if (!current()) return;
			const result = await saveInboxHistoryBatch({
				threads: threads
					.filter(allowedThread)
					.slice(saveOffset, saveOffset + HISTORY_BATCH),
				allowed: (thread) => current() && allowedThread(thread),
				progress: (count) => {
					if (current()) progress = count;
				},
			});
			if (!current() || !(await savedChatHistory.consent()) || !current())
				return;
			savedCount = result.saved;
			saveOffset += progress;
			failed = result.failed > 0;
		} catch {
			if (current()) failed = true;
		} finally {
			if (current()) {
				busy = false;
				saving = false;
			}
		}
	}
	function download() {
		if (!prepared || !eligible || busy || !open || !shown.length) return;
		downloadInboxHistory(prepared);
	}
	async function openThread(thread: HistoryThread) {
		if (!allowedThread(thread)) return;
		close();
		await goto("/chat/" + thread.id);
	}
</script>

<Button
	variant="outline"
	class="min-h-11 w-full justify-start"
	disabled={!eligible || threads.length === 0}
	onclick={() => void openSearch()}>{t("chat.inboxHistory.title")}</Button
>
<Dialog.Root
	bind:open={
		() => open,
		(next) => {
			if (!next) close();
		}
	}
>
	<Dialog.Content class="max-h-[85dvh] overflow-auto">
		<Dialog.Header>
			<Dialog.Title>{t("chat.inboxHistory.title")}</Dialog.Title>
			<Dialog.Description
				>{t("chat.inboxHistory.description")}</Dialog.Description
			>
		</Dialog.Header>
		{#if open && eligible}
			<form
				class="grid gap-2"
				onsubmit={(event) => {
					event.preventDefault();
					void begin(false);
				}}
			>
				<label for={id + "-scope"}>{t("chat.inboxHistory.scope")}</label
				>
				<select
					id={id + "-scope"}
					bind:value={mode}
					disabled={busy}
					onchange={clearResults}
					class="min-h-11 rounded-md border border-border bg-background px-2"
				>
					<option value="current"
						>{t("chat.inboxHistory.current")}</option
					>
					{#if consent}<option value="saved"
							>{t("chat.inboxHistory.saved")}</option
						>{/if}
				</select>
				<label for={id + "-query"}>{t("chat.inboxHistory.query")}</label
				>
				<input
					id={id + "-query"}
					type="search"
					bind:value={query}
					maxlength={200}
					oninput={clearResults}
					disabled={busy}
					autocomplete="off"
					class="min-h-11 rounded-md border border-border bg-background px-3"
				/>
				<Button type="submit" disabled={busy || !query.trim()}
					>{t("chat.inboxHistory.search")}</Button
				>
			</form>
			<p class="text-sm text-muted-foreground">
				{t("chat.inboxHistory.loaded", { count: threads.length })}
				{#if hasMore}{t("chat.inboxHistory.moreInbox")}{/if}
			</p>
			{#if consent}
				{#if savedCount !== null}<p role="status">
						{t("chat.inboxHistory.savedCount", {
							count: savedCount,
						})}
					</p>{/if}
				{#if !saveConfirm && !saving}<Button
						variant="outline"
						disabled={busy || saveOffset >= threads.length}
						onclick={() => {
							saveConfirm = true;
						}}
						>{t(
							saveOffset === 0
								? "chat.inboxHistory.saveRecent"
								: "chat.inboxHistory.saveNext",
						)}</Button
					>{/if}
				{#if saveConfirm}
					<p class="text-sm">{t("chat.inboxHistory.saveWarning")}</p>
					<Button disabled={busy} onclick={() => void saveRecent()}
						>{t("chat.inboxHistory.confirmSave")}</Button
					>
					<Button
						variant="outline"
						onclick={() => (saveConfirm = false)}
						>{t("common.actions.cancel")}</Button
					>
				{/if}
			{/if}
			{#if busy}<p role="status">
					{t("chat.inboxHistory.progress", { count: progress })}
				</p>
				<Button variant="outline" onclick={clearResults}
					>{t("common.actions.cancel")}</Button
				>{/if}
			{#if failed}<p role="alert">
					{t("chat.inboxHistory.failure")}
				</p>{/if}
			{#if searched}
				<p role="status">
					{t("chat.inboxHistory.results", { count: shown.length })}
				</p>
				{#if failures || partial}<p
						role="status"
						class="text-sm text-muted-foreground"
					>
						{t("chat.inboxHistory.partial")}
					</p>{/if}
				<ul
					class="grid gap-2"
					aria-label={t("chat.inboxHistory.resultsLabel")}
				>
					{#each shown as row (row.thread.id + ":" + row.messageId)}
						<li class="rounded-lg bg-muted p-2">
							<p class="font-medium break-words" translate="no">
								{row.thread.name || String(row.thread.peerId)}
							</p>
							<p
								class="break-words whitespace-pre-wrap"
								translate="no"
							>
								{row.text}
							</p>
							<time
								class="text-xs text-muted-foreground"
								datetime={new Date(row.timestamp).toISOString()}
								>{new Date(
									row.timestamp,
								).toLocaleString()}</time
							>
							<Button
								variant="ghost"
								class="w-full"
								disabled={busy}
								onclick={() => void openThread(row.thread)}
								>{t("chat.inboxHistory.openChat")}</Button
							>
						</li>
					{/each}
				</ul>
				{#if shown.length && !confirming && !prepared}<Button
						variant="outline"
						disabled={busy}
						onclick={() => {
							confirming = true;
						}}>{t("chat.inboxHistory.export")}</Button
					>{/if}
				{#if confirming}
					<p role="status" class="text-sm">
						{t("chat.inboxHistory.exportWarning")}
					</p>
					<Button disabled={busy} onclick={() => void prepareExport()}
						>{t("chat.inboxHistory.confirmExport")}</Button
					>
					<Button
						variant="outline"
						onclick={() => (confirming = false)}
						>{t("common.actions.cancel")}</Button
					>
				{/if}
				{#if prepared}
					<label for={id + "-export"}
						>{t("chat.inboxHistory.exportText")}</label
					>
					<textarea
						id={id + "-export"}
						readonly
						rows={6}
						value={prepared}
						class="w-full rounded-md border border-border bg-background p-2"
					></textarea>
					<Button variant="outline" onclick={download}
						>{t("chat.inboxHistory.download")}</Button
					>
				{/if}
				{#if offset < captured.length}<Button
						variant="outline"
						disabled={busy}
						onclick={() => void begin(true)}
						>{t("chat.inboxHistory.next")}</Button
					>{/if}
			{/if}
		{/if}
		<Button variant="outline" onclick={close}
			>{t("common.actions.close")}</Button
		>
	</Dialog.Content>
</Dialog.Root>
