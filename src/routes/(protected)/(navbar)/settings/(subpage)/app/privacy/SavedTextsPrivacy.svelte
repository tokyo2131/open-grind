<script lang="ts">
	import { onDestroy, onMount, tick, untrack } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import { appLifecycle } from "#lib/api/app-lifecycle.svelte.ts";
	import { savedChatHistory } from "#lib/chat/saved-chat-history.ts";
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { appLockCanShowContent } from "#lib/platform/app-lock.svelte.ts";
	import { looksLikeIos } from "#lib/platform/os.ts";

	type Status =
		| "loading"
		| "enabled"
		| "disabled"
		| "unavailable"
		| "erased"
		| "eraseFailed";
	const supported = looksLikeIos();
	const owner = accountEpoch();
	let status = $state<Status>("unavailable");
	let visible = $state(false);
	let accountCurrent = $state(true);
	let confirming = $state(false);
	let erasing = $state(false);
	let sequence = 0;
	let statusText = $state<HTMLParagraphElement>();
	let trigger = $state<HTMLButtonElement | null>(null);
	let cancel = $state<HTMLButtonElement | null>(null);
	const available = $derived(
		supported &&
			visible &&
			accountCurrent &&
			appLifecycle.active &&
			appLockCanShowContent(),
	);

	function invalidate() {
		sequence++;
		status = "unavailable";
		confirming = false;
		erasing = false;
	}

	function current(revision: number): boolean {
		return (
			revision === sequence &&
			available &&
			isAccountEpochCurrent(owner) &&
			!document.hidden
		);
	}

	onMount(() => {
		if (!supported) return;
		const release = registerAccountCache({
			reset: () => {
				accountCurrent = false;
				invalidate();
			},
		});
		const visibility = () => {
			visible = !document.hidden;
			if (!visible) invalidate();
		};
		const hide = () => {
			visible = false;
			invalidate();
		};
		visibility();
		document.addEventListener("visibilitychange", visibility);
		window.addEventListener("pagehide", hide);
		window.addEventListener("pageshow", visibility);
		return () => {
			release();
			document.removeEventListener("visibilitychange", visibility);
			window.removeEventListener("pagehide", hide);
			window.removeEventListener("pageshow", visibility);
		};
	});
	onDestroy(() => {
		sequence++;
	});

	$effect(() => {
		if (available) untrack(() => void refresh());
		else untrack(invalidate);
	});

	async function refresh() {
		if (!current(sequence) || erasing) return;
		const revision = ++sequence;
		confirming = false;
		status = "loading";
		try {
			const enabled = await savedChatHistory.consent();
			if (current(revision)) status = enabled ? "enabled" : "disabled";
		} catch {
			if (current(revision)) status = "unavailable";
		}
	}

	async function confirmErase() {
		if (!current(sequence) || status !== "enabled" || erasing) return;
		confirming = true;
		await tick();
		if (confirming) cancel?.focus();
	}

	async function cancelErase() {
		confirming = false;
		await tick();
		if (current(sequence)) trigger?.focus();
	}

	async function erase() {
		if (
			!current(sequence) ||
			!confirming ||
			status !== "enabled" ||
			erasing
		)
			return;
		const revision = ++sequence;
		const startingFocus = document.activeElement;
		erasing = true;
		try {
			await savedChatHistory.setConsent(false);
			if (current(revision)) status = "erased";
		} catch {
			if (current(revision)) status = "eraseFailed";
		} finally {
			if (current(revision)) {
				confirming = false;
				erasing = false;
				await tick();
				if (
					current(revision) &&
					(document.activeElement === startingFocus ||
						document.activeElement === document.body)
				)
					statusText?.focus();
			}
		}
	}
</script>

{#if supported && accountCurrent}
	<section
		aria-labelledby="saved-texts-privacy-title"
		class="grid min-w-0 gap-2 rounded-xl border border-border p-3"
	>
		<h2 class="text-base font-semibold" id="saved-texts-privacy-title">
			{t("settings.app.savedTexts.title")}
		</h2>
		<p class="text-sm text-muted-foreground">
			{t("settings.app.savedTexts.description")}
		</p>
		<p class="text-sm" role="status" tabindex="-1" bind:this={statusText}>
			{t(`settings.app.savedTexts.${status}`)}
		</p>
		{#if status === "enabled" && available}
			{#if confirming}
				<div
					class="grid gap-2"
					role="group"
					aria-label={t("settings.app.savedTexts.confirm")}
				>
					<p class="text-sm">
						{t("settings.app.savedTexts.erasePrompt")}
					</p>
					<div class="flex flex-wrap gap-2">
						<Button
							type="button"
							variant="outline"
							class="min-h-11"
							disabled={erasing}
							bind:ref={cancel}
							onclick={() => void cancelErase()}
							>{t("common.actions.cancel")}</Button
						>
						<Button
							type="button"
							variant="destructive"
							class="min-h-11"
							disabled={erasing}
							aria-busy={erasing}
							onclick={() => void erase()}
							>{t("settings.app.savedTexts.confirm")}</Button
						>
					</div>
				</div>
			{:else}
				<Button
					type="button"
					variant="outline"
					class="min-h-11 justify-self-start"
					bind:ref={trigger}
					onclick={() => void confirmErase()}
					>{t("chat.conversation.savedHistory.erase")}</Button
				>
			{/if}
		{:else if available && (status === "unavailable" || status === "eraseFailed")}
			<Button
				type="button"
				variant="outline"
				class="min-h-11 justify-self-start"
				onclick={() => void refresh()}
				>{t("settings.app.savedTexts.retry")}</Button
			>
		{/if}
	</section>
{/if}
