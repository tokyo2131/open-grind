<script lang="ts">
	import EyeSlashIcon from "phosphor-svelte/lib/EyeSlashIcon";
	import { tick } from "svelte";

	import { Button } from "#lib/components/ui/button/index.ts";
	import * as Dialog from "#lib/components/ui/dialog/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import type { LocalHiddenInbox } from "#lib/chat/local-hidden-inbox.svelte.ts";
	import type { HiddenConversation } from "#lib/model/messaging/hidden-inbox.ts";

	let { hidden }: { hidden: LocalHiddenInbox } = $props();
	let open = $state(false);
	let pending = $state<string | null>(null);
	let body: HTMLDivElement | undefined = $state();

	$effect(() => {
		if (!hidden.enabled) open = false;
	});

	async function unhide(entry: HiddenConversation, from: HTMLElement) {
		if (pending !== null) return;
		const wasFocused = from === document.activeElement;
		pending = entry.id;
		try {
			await hidden.setHidden([entry], false);
		} finally {
			pending = null;
			if (wasFocused) {
				await tick();
				if (from.isConnected) from.focus();
				else body?.focus();
			}
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				type="button"
				variant="ghost"
				class="min-h-11 self-end"
				data-slot="hidden-conversations-trigger"
				disabled={!hidden.enabled}
			>
				<EyeSlashIcon aria-hidden="true" />
				{t("chat.conversations.hidden.title")}
			</Button>
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content showCloseButton>
		<Dialog.Header>
			<Dialog.Title>{t("chat.conversations.hidden.title")}</Dialog.Title>
			<Dialog.Description>
				{t("chat.conversations.hidden.description")}
			</Dialog.Description>
		</Dialog.Header>
		<Dialog.Body>
			<div bind:this={body} tabindex="-1">
				{#if hidden.entries.length > 0}
					<ul class="grid gap-2">
						{#each hidden.entries as entry (entry.id)}
							{@const name =
								entry.name ||
								t("chat.conversations.hidden.unnamed")}
							<li
								class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2"
							>
								<bdi
									class="min-w-0 wrap-anywhere"
									translate={entry.name ? "no" : undefined}
									>{name}</bdi
								>
								<Button
									type="button"
									class="min-h-11 shrink-0"
									variant="secondary"
									disabled={pending !== null}
									aria-label={t(
										"chat.conversations.hidden.unhideNamed",
										{ name },
									)}
									onclick={(event) =>
										void unhide(entry, event.currentTarget)}
								>
									{t("chat.conversations.hidden.unhide")}
								</Button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-muted-foreground">
						{t("chat.conversations.hidden.empty")}
					</p>
				{/if}
			</div>
		</Dialog.Body>
	</Dialog.Content>
</Dialog.Root>
