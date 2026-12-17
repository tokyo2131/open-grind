<script lang="ts">
	import { tick } from "svelte";

	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";

	type Kind = "thread" | "all";
	let {
		busy,
		confirming,
		onAsk,
		onCancel,
		onConfirm,
	}: {
		busy: boolean;
		confirming: Kind | null;
		onAsk: (kind: Kind) => void;
		onCancel: () => void;
		onConfirm: () => void;
	} = $props();
	let cancelButton = $state<HTMLButtonElement | null>(null);
	let threadButton = $state<HTMLButtonElement | null>(null);
	let allButton = $state<HTMLButtonElement | null>(null);

	async function ask(kind: Kind) {
		onAsk(kind);
		await tick();
		if (confirming === kind) cancelButton?.focus({ preventScroll: true });
	}

	async function cancel() {
		const kind = confirming;
		onCancel();
		await tick();
		(kind === "thread" ? threadButton : allButton)?.focus({
			preventScroll: true,
		});
	}
</script>

{#if confirming}
	<p class="text-sm">
		{t(
			confirming === "thread"
				? "chat.conversation.savedHistory.eraseThreadPrompt"
				: "chat.conversation.savedHistory.erasePrompt",
		)}
	</p>
	<div class="flex flex-wrap gap-2">
		<Button
			type="button"
			variant="secondary"
			disabled={busy}
			bind:ref={cancelButton}
			onclick={() => void cancel()}
			>{t("chat.conversation.savedHistory.cancel")}</Button
		>
		<Button
			type="button"
			variant="destructive"
			disabled={busy}
			onclick={onConfirm}
			>{t(
				confirming === "thread"
					? "chat.conversation.savedHistory.eraseThread"
					: "chat.conversation.savedHistory.erase",
			)}</Button
		>
	</div>
{:else}
	<Button
		type="button"
		variant="outline"
		disabled={busy}
		bind:ref={threadButton}
		onclick={() => void ask("thread")}
		>{t("chat.conversation.savedHistory.startEraseThread")}</Button
	>
	<Button
		type="button"
		variant="ghost"
		disabled={busy}
		bind:ref={allButton}
		onclick={() => void ask("all")}
		>{t("chat.conversation.savedHistory.erase")}</Button
	>
{/if}
