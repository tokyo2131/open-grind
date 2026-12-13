<script lang="ts">
	import {
		preferencesLoaded,
		preferencesSnapshot,
		setPreferences,
	} from "#lib/app-data/preferences.svelte.ts";
	import { t } from "#lib/i18n/index.ts";
	import {
		APPEARANCE_PRESETS,
		appearanceForPreset,
		type AppearancePreset,
		applyAppearance,
		colorsOf,
		type ThemeColors,
	} from "#lib/theme/appearance.ts";

	const appearance = $derived(preferencesSnapshot().appearance);
	const colors = $derived(colorsOf(appearance));

	const swatch: Record<Exclude<AppearancePreset, "custom">, string> = {
		nightgilt: "#f5c451",
		ink: "#f4f1ea",
		violet: "#c4b5fd",
		tide: "#7dd3fc",
	};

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

<div
	class="liquid-glass flex flex-col gap-3 rounded-2xl p-4"
	role="group"
	aria-label={t("settings.app.appearance.title")}
	data-slot="appearance"
>
	<div>
		<p class="text-sm font-medium">{t("settings.app.appearance.title")}</p>
		<p class="text-sm text-muted-foreground">
			{t("settings.app.appearance.description")}
		</p>
	</div>
	<div class="flex flex-wrap gap-2">
		{#each APPEARANCE_PRESETS as preset (preset)}
			<button
				type="button"
				class="liquid-glass inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm"
				aria-pressed={appearance.preset === preset}
				disabled={!preferencesLoaded()}
				onclick={() => {
					if (preset === "custom") paint({});
					else choose(preset);
				}}
			>
				{#if preset !== "custom"}
					<span
						class="size-4 rounded-full border border-white/40"
						style:background={swatch[preset]}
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
				class="size-11 cursor-pointer rounded-full border-0 bg-transparent p-0"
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
				class="size-11 cursor-pointer rounded-full border-0 bg-transparent p-0"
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
				class="size-11 cursor-pointer rounded-full border-0 bg-transparent p-0"
				aria-label={t("settings.app.appearance.glass")}
				value={colors.glass}
				oninput={(event) => paint({ glass: event.currentTarget.value })}
			/>
		</label>
	</div>
</div>
