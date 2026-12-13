<script lang="ts">
	import {
		preferencesLoaded,
		preferencesSnapshot,
		setPreferences,
	} from "#lib/app-data/preferences.svelte.ts";
	import * as Item from "#lib/components/ui/item/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import {
		APPEARANCE_PRESETS,
		appearanceForPreset,
		type AppearancePreset,
		applyAppearance,
		colorsOf,
		PRESET_COLORS,
		type ThemeColors,
	} from "#lib/theme/appearance.ts";

	const appearance = $derived(preferencesSnapshot().appearance);
	const colors = $derived(colorsOf(appearance));

	function choose(preset: Exclude<AppearancePreset, "custom">) {
		const next = appearanceForPreset(preset);
		applyAppearance(next);
		void setPreferences({ appearance: next });
	}

	function paint(patch: Partial<ThemeColors>) {
		const next = {
			preset: "custom" as const,
			accent: colors.accent,
			background: colors.background,
			glass: colors.glass,
			...patch,
		};
		applyAppearance(next);
		void setPreferences({ appearance: next });
	}
</script>

<Item.Root variant="outline" class="gap-3 p-4" data-slot="appearance">
	<Item.Content class="gap-1">
		<Item.Title>{t("settings.app.appearance.title")}</Item.Title>
		<Item.Description>
			{t("settings.app.appearance.description")}
		</Item.Description>
	</Item.Content>
	<div
		class="flex flex-wrap gap-2"
		role="group"
		aria-label={t("settings.app.appearance.title")}
	>
		{#each APPEARANCE_PRESETS as preset (preset)}
			<button
				type="button"
				class="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-3 text-sm aria-pressed:border-primary"
				aria-pressed={appearance.preset === preset}
				disabled={!preferencesLoaded()}
				onclick={() => {
					if (preset === "custom") paint({});
					else choose(preset);
				}}
			>
				{#if preset !== "custom"}
					<span
						class="size-4 rounded-full border border-border"
						style:background={PRESET_COLORS[preset].accent}
					></span>
				{/if}
				{t(`settings.app.appearance.presets.${preset}`)}
			</button>
		{/each}
	</div>
	<div class="grid grid-cols-3 gap-2">
		<label
			class="flex min-h-11 flex-col gap-1 text-xs text-muted-foreground"
		>
			{t("settings.app.appearance.accent")}
			<input
				type="color"
				class="size-11 rounded-md border border-border bg-transparent p-1"
				aria-label={t("settings.app.appearance.accent")}
				value={colors.accent}
				oninput={(event) =>
					paint({ accent: event.currentTarget.value })}
			/>
		</label>
		<label
			class="flex min-h-11 flex-col gap-1 text-xs text-muted-foreground"
		>
			{t("settings.app.appearance.background")}
			<input
				type="color"
				class="size-11 rounded-md border border-border bg-transparent p-1"
				aria-label={t("settings.app.appearance.background")}
				value={colors.background}
				oninput={(event) =>
					paint({ background: event.currentTarget.value })}
			/>
		</label>
		<label
			class="flex min-h-11 flex-col gap-1 text-xs text-muted-foreground"
		>
			{t("settings.app.appearance.glass")}
			<input
				type="color"
				class="size-11 rounded-md border border-border bg-transparent p-1"
				aria-label={t("settings.app.appearance.glass")}
				value={colors.glass}
				oninput={(event) => paint({ glass: event.currentTarget.value })}
			/>
		</label>
	</div>
</Item.Root>
