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
	class="grid max-h-44 gap-1 overflow-y-auto rounded-xl border border-border bg-popover p-1"
>
	{#each actions as action (action.alias)}
		<button
			type="button"
			class="flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 text-start text-sm hover:bg-secondary focus-visible:ring-2"
			onclick={() => onSelect(action)}
			onkeydown={(event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					event.stopPropagation();
					onDismiss();
					return;
				}
				if (
					!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
				)
					return;
				const buttons = Array.from(
					ref?.querySelectorAll("button") ?? [],
				);
				const at = buttons.indexOf(event.currentTarget);
				if (at < 0) return;
				event.preventDefault();
				const next =
					event.key === "Home"
						? 0
						: event.key === "End"
							? buttons.length - 1
							: (at +
									(event.key === "ArrowDown"
										? 1
										: buttons.length - 1)) %
								buttons.length;
				buttons[next]?.focus();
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
