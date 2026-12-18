<script lang="ts">
	import { showErrorToast } from "#lib/api/error-toast.ts";
	import {
		preferencesLoaded,
		preferencesSnapshot,
		setPreferences,
	} from "#lib/app-data/preferences.svelte.ts";
	import { t } from "#lib/i18n/index.ts";
	import {
		APPEARANCE_MODES,
		type AppearanceMode,
	} from "#lib/theme/appearance-mode.ts";

	let pending = $state<AppearanceMode | null>(null);
	let attempt = 0;
	const current = $derived(pending ?? preferencesSnapshot().appearanceMode);

	function choose(appearanceMode: AppearanceMode) {
		if (appearanceMode === current) return;
		const stamp = ++attempt;
		pending = appearanceMode;
		void setPreferences({ appearanceMode })
			.catch((error: unknown) => {
				if (stamp === attempt)
					showErrorToast({
						label: t("settings.setting.errors.saveFailed"),
						error,
					});
			})
			.finally(() => {
				if (stamp === attempt) pending = null;
			});
	}
</script>

<fieldset
	class="space-y-2 rounded-2xl border bg-card p-3"
	disabled={!preferencesLoaded()}
	aria-describedby="quick-appearance-description"
>
	<legend class="px-1 font-medium"
		>{t("settings.app.quickAppearance.title")}</legend
	>
	<p id="quick-appearance-description" class="text-sm text-muted-foreground">
		{t("settings.app.quickAppearance.description")}
	</p>
	<div class="grid grid-cols-2 gap-2">
		{#each APPEARANCE_MODES as mode (mode)}
			<label
				class="flex min-h-11 items-center gap-2 rounded-lg border px-2 text-sm text-foreground has-checked:border-ring"
			>
				<input
					type="radio"
					name="quick-appearance-mode"
					value={mode}
					checked={current === mode}
					onchange={() => choose(mode)}
					class="size-4 shrink-0 accent-primary"
				/>
				<span class="wrap-anywhere"
					>{t(`settings.app.quickAppearance.${mode}`)}</span
				>
			</label>
		{/each}
	</div>
</fieldset>
