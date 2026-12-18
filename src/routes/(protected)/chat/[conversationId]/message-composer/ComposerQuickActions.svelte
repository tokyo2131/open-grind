<script lang="ts">
	import { t } from "#lib/i18n/index.ts";
	import type { ComposerCommand } from "./composer-commands";

	let {
		id,
		actions,
		onSelect,
		onDismiss,
		ref = $bindable(null),
	}: {
		id: string;
		actions: readonly ComposerCommand[];
		onSelect: (action: ComposerCommand) => void;
		onDismiss: () => void;
		ref?: HTMLDivElement | null;
	} = $props();
</script>

<div
	bind:this={ref}
	{id}
	role="group"
	aria-label={t("chat.composer.commands.title")}
	data-slot="composer-quick-actions"
	class="grid gap-1 rounded-xl border border-border bg-popover p-1"
>
	{#each actions as action (action.alias)}
		<button
			type="button"
			class="flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 text-start text-sm hover:bg-secondary focus-visible:ring-2"
			onclick={() => onSelect(action)}
			onkeydown={(event) => {
				if (event.key !== "Escape") return;
				event.preventDefault();
				event.stopPropagation();
				onDismiss();
			}}
		>
			{t(action.label)}
			<code
				aria-hidden="true"
				translate="no"
				class="shrink-0 text-xs text-muted-foreground"
				>/{action.alias}</code
			>
		</button>
	{/each}
</div>
