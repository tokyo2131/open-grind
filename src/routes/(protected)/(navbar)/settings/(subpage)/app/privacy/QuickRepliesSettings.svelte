<script lang="ts">
	import { page } from "$app/state";

	import { preferencesLoaded } from "#lib/app-data/preferences.svelte.ts";
	import {
		editQuickReplies,
		quickRepliesFor,
	} from "#lib/chat/quick-replies.svelte.ts";
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";

	const owner = $derived(page.data.ourProfileId as number);
	const phrases = $derived(quickRepliesFor(owner));
	let phrase = $state("");
	let transfer = $state("");
	let transferOpen = $state(false);
	let busy = $state(false);
	let message = $state("");
	let error = $state(false);
	const id = $props.id();

	async function save(
		update: (items: readonly string[]) => readonly string[],
	) {
		if (busy || !preferencesLoaded()) return false;
		busy = true;
		message = "";
		error = false;
		try {
			if (!(await editQuickReplies(owner, update)))
				throw new Error("Account changed");
			message = t("chat.quickReplies.saved");
			return true;
		} catch {
			error = true;
			message = t("chat.quickReplies.invalid");
			return false;
		} finally {
			busy = false;
		}
	}
	async function add() {
		if (!phrase.trim()) return;
		if (await save((items) => [...items, phrase])) phrase = "";
	}
	function exportPhrases() {
		transfer = phrases.join("\n");
		transferOpen = true;
		error = false;
		message = t("chat.quickReplies.copied");
	}
</script>

<section
	id="quick-replies"
	data-slot="quick-replies-settings"
	class="grid gap-3 rounded-xl border border-border p-3"
>
	<h2 class="text-base font-semibold">{t("chat.quickReplies.title")}</h2>
	<p class="text-sm text-muted-foreground">
		{t("chat.quickReplies.description")}
	</p>
	<form
		class="grid gap-2"
		onsubmit={(event) => {
			event.preventDefault();
			void add();
		}}
	>
		<label for={id + "-phrase"} class="text-sm font-medium"
			>{t("chat.quickReplies.new")}</label
		>
		<input
			id={id + "-phrase"}
			class="min-h-11 rounded-md border border-border bg-background px-3"
			maxlength={500}
			bind:value={phrase}
			disabled={busy}
		/>
		<Button
			type="submit"
			disabled={busy || !phrase.trim() || !preferencesLoaded()}
			>{t("chat.quickReplies.add")}</Button
		>
	</form>
	{#if phrases.length === 0}
		<p class="text-sm text-muted-foreground">
			{t("chat.quickReplies.empty")}
		</p>
	{:else}
		<ul class="grid gap-1" aria-label={t("chat.quickReplies.title")}>
			{#each phrases as saved (saved)}
				<li
					class="flex items-center justify-between gap-2 rounded-md bg-muted px-2 py-1"
				>
					<span class="min-w-0 flex-1 break-words" translate="no"
						>{saved}</span
					>
					<Button
						variant="ghost"
						size="sm"
						aria-label={t("chat.quickReplies.delete", {
							phrase: saved,
						})}
						disabled={busy}
						onclick={() =>
							void save((items) =>
								items.filter((item) => item !== saved),
							)}>{t("common.actions.delete")}</Button
					>
				</li>
			{/each}
		</ul>
	{/if}
	<div class="flex flex-wrap gap-2">
		<Button
			variant="outline"
			onclick={() => (transferOpen = !transferOpen)}
			aria-expanded={transferOpen}
			aria-controls={id + "-transfer"}
			>{t("chat.quickReplies.import")}</Button
		>
		<Button
			variant="outline"
			onclick={exportPhrases}
			disabled={!phrases.length}>{t("chat.quickReplies.export")}</Button
		>
	</div>
	{#if transferOpen}
		<div id={id + "-transfer"} class="grid gap-2">
			<label for={id + "-lines"} class="text-sm"
				>{t("chat.quickReplies.lines")}</label
			>
			<textarea
				id={id + "-lines"}
				rows={5}
				maxlength={51000}
				class="rounded-md border border-border bg-background p-2"
				bind:value={transfer}
			></textarea>
			<Button
				disabled={busy || !transfer.trim()}
				onclick={async () => {
					if (
						await save((items) => [
							...items,
							...transfer.split(/\r?\n/),
						])
					)
						transfer = "";
				}}>{t("chat.quickReplies.merge")}</Button
			>
		</div>
	{/if}
	<p
		role={error ? "alert" : "status"}
		class={["text-sm", {"text-destructive": error, "text-muted-foreground": !error}]}
	>
		{message}
	</p>
</section>
