<script lang="ts">
	import ChatTextIcon from "phosphor-svelte/lib/ChatTextIcon";
	import { onMount } from "svelte";

	import {
		createSavedPhrase,
		deleteSavedPhrase,
		getSavedPhrases,
		noteSavedPhraseUsed,
		type SavedPhrase,
	} from "#lib/api/messaging/phrases.ts";
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";

	let {
		disabled = false,
		onInsert,
	}: { disabled?: boolean; onInsert: (text: string) => void } = $props();

	let phrases = $state<SavedPhrase[]>([]);
	let open = $state(false);
	let draft = $state("");
	let error = $state<string | null>(null);

	$effect(() => {
		if (disabled) open = false;
	});

	onMount(() => {
		void getSavedPhrases()
			.then((next) => {
				phrases = next;
			})
			.catch(() => {
				error = t("chat.composer.phrases.loadFailed");
			});
	});

	async function addPhrase() {
		const text = draft.trim();
		if (!text) return;
		try {
			const phrase = await createSavedPhrase(text);
			phrases = [...phrases, phrase];
			draft = "";
			error = null;
		} catch {
			error = t("chat.composer.phrases.saveFailed");
		}
	}

	async function removePhrase(id: string) {
		try {
			await deleteSavedPhrase(id);
			phrases = phrases.filter((phrase) => phrase.id !== id);
		} catch {
			error = t("chat.composer.phrases.deleteFailed");
		}
	}

	function insert(phrase: SavedPhrase) {
		onInsert(phrase.text);
		void noteSavedPhraseUsed(phrase.id).catch(() => {});
		open = false;
	}
</script>

<div class="relative flex items-end">
	<Button
		type="button"
		variant="ghost"
		size="icon"
		class={[
			"focus-ring-overlay relative h-(--composer-line-height) w-11 cursor-pointer rounded-composer bg-popover bg-linear-to-r text-muted-foreground hover:text-foreground",
			{
				"from-input/50 to-input/50": !disabled,
				"from-input/25 to-input/25": disabled,
			},
		]}
		aria-expanded={open}
		aria-label={t("chat.composer.phrases.open")}
		title={t("chat.composer.phrases.open")}
		{disabled}
		onclick={() => (open = !open)}
	>
		<ChatTextIcon class="size-5.5" aria-hidden="true" />
	</Button>
	{#if open}
		<div
			data-slot="composer-phrases"
			class="absolute bottom-full z-30 mb-2 w-64 rounded-xl border bg-popover p-2 shadow-md"
		>
			{#if error}
				<p class="px-1 pb-1 text-xs text-destructive">{error}</p>
			{/if}
			<ul class="max-h-40 overflow-auto">
				{#each phrases as phrase (phrase.id)}
					<li class="flex items-center gap-1">
						<button
							type="button"
							class="min-w-0 flex-1 truncate rounded-md px-2 py-1 text-start text-sm"
							onclick={() => insert(phrase)}
						>
							{phrase.text}
						</button>
						<button
							type="button"
							class="px-2 text-xs text-muted-foreground"
							aria-label={t("chat.composer.phrases.delete", {
								text: phrase.text,
							})}
							onclick={() => void removePhrase(phrase.id)}
						>
							×
						</button>
					</li>
				{:else}
					<li class="px-2 py-1 text-xs text-muted-foreground">
						{t("chat.composer.phrases.empty")}
					</li>
				{/each}
			</ul>
			<div class="mt-2 flex gap-1">
				<input
					class="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 text-sm"
					placeholder={t("chat.composer.phrases.placeholder")}
					bind:value={draft}
					onkeydown={(event) => {
						if (event.key !== "Enter") return;
						event.preventDefault();
						event.stopPropagation();
						void addPhrase();
					}}
				/>
				<button
					type="button"
					class="px-2 text-sm"
					onclick={(event) => {
						event.stopPropagation();
						void addPhrase();
					}}
				>
					{t("chat.composer.phrases.add")}
				</button>
			</div>
		</div>
	{/if}
</div>
