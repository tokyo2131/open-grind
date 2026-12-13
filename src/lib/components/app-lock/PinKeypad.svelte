<script lang="ts">
	import BackspaceIcon from "phosphor-svelte/lib/BackspaceIcon";

	import { t } from "#lib/i18n/index.ts";
	import { PIN_LENGTH } from "#lib/platform/pin-flow.ts";

	let {
		entry,
		disabled = false,
		onDigit,
		onDelete,
	}: {
		entry: string;
		disabled?: boolean;
		onDigit: (digit: string) => void;
		onDelete: () => void;
	} = $props();

	const keys = [
		"1",
		"2",
		"3",
		"4",
		"5",
		"6",
		"7",
		"8",
		"9",
		"",
		"0",
		"delete",
	];
	const marks = $derived.by(() => {
		const dots: { index: number; filled: boolean }[] = [];
		for (let index = 0; index < PIN_LENGTH; index += 1) {
			dots.push({ index, filled: index < entry.length });
		}
		return dots;
	});
</script>

<div class="flex flex-col items-center gap-6">
	<div
		class="flex gap-3"
		role="img"
		aria-label={t("settings.app.pin.a11y.entered")}
	>
		{#each marks as mark (mark.index)}
			<span
				class={[
					"size-3 rounded-full border-[0.5px] border-primary/70",
					{
						"bg-primary": mark.filled,
						"bg-transparent": !mark.filled,
					},
				]}
			></span>
		{/each}
	</div>
	<div
		class="grid grid-cols-3 gap-3"
		role="group"
		aria-label={t("settings.app.pin.a11y.keypad")}
	>
		{#each keys as key (key === "" ? "spacer" : key)}
			{#if key === ""}
				<span></span>
			{:else if key === "delete"}
				<button
					type="button"
					class="grid size-16 min-h-11 min-w-11 place-items-center rounded-full border-[0.5px] border-border bg-card/70 text-foreground backdrop-blur-xl disabled:opacity-40"
					aria-label={t("settings.app.pin.a11y.delete")}
					{disabled}
					onclick={onDelete}
				>
					<BackspaceIcon class="size-6" />
				</button>
			{:else}
				<button
					type="button"
					class="grid size-16 min-h-11 min-w-11 place-items-center rounded-full border-[0.5px] border-border bg-card/70 text-2xl font-medium text-foreground backdrop-blur-xl disabled:opacity-40"
					aria-label={t("settings.app.pin.a11y.digit", {
						digit: key,
					})}
					{disabled}
					onclick={() => onDigit(key)}
				>
					{key}
				</button>
			{/if}
		{/each}
	</div>
</div>
