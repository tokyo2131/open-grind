<script lang="ts">
	import { onDestroy } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import {
		preferencesLoaded,
		preferencesSnapshot,
		updatePreferences,
	} from "#lib/app-data/preferences.svelte.ts";
	import SwitchField from "#lib/components/ui/switch-field/SwitchField.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import {
		type Appearance,
		APPEARANCE_PRESETS,
		appearanceForPreset,
		type AppearancePreset,
		colorsOf,
		DEFAULT_APPEARANCE,
		editColors,
		PRESET_COLORS,
		removeTheme,
		SAVED_THEME_LIMIT,
		selectSavedTheme,
		storeTheme,
		type ThemeColors,
		themeTokens,
	} from "#lib/theme/appearance.ts";
	import {
		PaletteChangedError,
		sameSavedPalette,
		type SavedPalette,
		savedPalette,
		writeSavedPalette,
	} from "#lib/theme/palette-preferences.ts";
	import {
		type AppearanceDockStatus,
		observeAppearanceDock,
	} from "./appearance-dock-status";
	import DisplayBackup from "./DisplayBackup.svelte";
	import ThemeBackup from "./ThemeBackup.svelte";

	const ios = currentPlatform() === "ios";
	let draft = $state<Appearance>({ ...DEFAULT_APPEARANCE, savedThemes: [] });
	let dirty = $state(false);
	let busy = $state(false);
	let failure = $state<"saveFailed" | "undoFailed" | "paletteChanged" | null>(
		null,
	);
	let saved = $state<"applied" | "undone" | null>(null);
	type PaletteUndo = {
		before: SavedPalette;
		after: SavedPalette;
		epoch: number;
	};
	let lastSave = $state.raw<PaletteUndo | null>(null);
	let mounted = true;
	let name = $state("");
	let confirmDelete = $state(false);
	let glassBusy = $state(false);
	let glassFailed = $state(false);
	let dockStatus = $state<AppearanceDockStatus>("nativeGlassHidden");
	const nativeGlass = $derived(preferencesSnapshot().appearance.nativeGlass);
	const colors = $derived(colorsOf(draft));
	const active = $derived(
		draft.savedThemes.find((theme) => theme.id === draft.activeThemeId),
	);
	const tokens = $derived(themeTokens(colors));
	const previewStyle = $derived(
		Object.entries(tokens)
			.map(([key, value]) => `${key}:${value}`)
			.join(";"),
	);
	const fields = ["accent", "background", "glass"] as const;
	const paletteCurrent = $derived(
		lastSave !== null &&
			sameSavedPalette(
				savedPalette(preferencesSnapshot().appearance),
				lastSave.after,
			),
	);
	const canUndo = $derived(
		paletteCurrent && !dirty && name === (active?.name ?? ""),
	);

	onDestroy(() => {
		mounted = false;
	});
	$effect(() =>
		registerAccountCache({
			reset: () => {
				lastSave = null;
				cancel();
			},
		}),
	);

	function clone(value: Appearance): Appearance {
		return {
			...value,
			savedThemes: value.savedThemes.map((theme) => ({ ...theme })),
		};
	}
	$effect(() => {
		if (ios)
			return observeAppearanceDock((status) => {
				dockStatus = status;
			});
	});

	async function setNativeGlass(checked: boolean) {
		glassBusy = true;
		glassFailed = false;
		try {
			await updatePreferences(({ appearance }) => ({
				appearance: { ...appearance, nativeGlass: checked },
			}));
		} catch {
			glassFailed = true;
		} finally {
			glassBusy = false;
		}
	}
	$effect(() => {
		const current = preferencesSnapshot().appearance;
		if (!preferencesLoaded() || dirty || busy) return;
		draft = clone(current);
		name =
			current.savedThemes.find(
				(theme) => theme.id === current.activeThemeId,
			)?.name ?? "";
	});
	function update(next: Appearance) {
		dirty = true;
		saved = null;
		failure = null;
		confirmDelete = false;
		draft = next;
	}
	function choose(preset: AppearancePreset) {
		update(
			preset === "custom"
				? { ...editColors(draft, {}), activeThemeId: null }
				: appearanceForPreset(preset, draft),
		);
		name = "";
	}
	function paint(field: keyof ThemeColors, value: string) {
		if (!/^#[0-9a-f]{6}$/i.test(value)) return;
		update(editColors(draft, { [field]: value }));
	}
	function select(id: string) {
		const theme = draft.savedThemes.find((entry) => entry.id === id);
		if (!theme) return;
		update(selectSavedTheme(draft, theme));
		name = theme.name;
	}
	async function changePalette(next: SavedPalette, undo?: PaletteUndo) {
		if (busy || glassBusy || !preferencesLoaded()) return;
		const before =
			undo?.after ?? savedPalette(preferencesSnapshot().appearance);
		const epoch = undo?.epoch ?? accountEpoch();
		const stillCurrent = () => mounted && isAccountEpochCurrent(epoch);
		busy = true;
		saved = null;
		failure = null;
		try {
			await writeSavedPalette({ expected: before, next, stillCurrent });
			if (!stillCurrent()) return;
			if (undo) lastSave = null;
			else if (!sameSavedPalette(before, next))
				lastSave = { before, after: next, epoch };
			cancel();
			saved = undo ? "undone" : "applied";
		} catch (error) {
			if (!stillCurrent()) return;
			if (error instanceof PaletteChangedError) {
				if (undo) lastSave = null;
				failure = "paletteChanged";
			} else {
				// A storage failure leaves the previous change available to retry.
				failure = undo ? "undoFailed" : "saveFailed";
			}
		} finally {
			busy = false;
		}
	}
	function commit(next: Appearance) {
		return changePalette(savedPalette(next));
	}
	function undo() {
		if (lastSave && canUndo)
			return changePalette(lastSave.before, lastSave);
	}
	async function saveNamed(asNew = false) {
		const title = name.trim();
		if (
			!title ||
			busy ||
			((!active || asNew) &&
				draft.savedThemes.length >= SAVED_THEME_LIMIT)
		)
			return;
		const id = !asNew && active ? active.id : crypto.randomUUID();
		const next = storeTheme(draft, { id, name: title, ...colors });
		await commit(next);
	}
	function cancel() {
		draft = clone(preferencesSnapshot().appearance);
		name =
			draft.savedThemes.find((theme) => theme.id === draft.activeThemeId)
				?.name ?? "";
		dirty = false;
		failure = null;
		saved = null;
		confirmDelete = false;
	}
	async function deleteActive() {
		if (!active) return;
		if (!confirmDelete) {
			confirmDelete = true;
			return;
		}
		const next = removeTheme(draft, active.id);
		confirmDelete = false;
		await commit(next);
	}
</script>

<section class="studio" data-slot="appearance" aria-labelledby="theme-title">
	<div class="intro">
		<h2 id="theme-title">{t("settings.app.appearance.title")}</h2>
		<p>{t("settings.app.appearance.description")}</p>
	</div>
	{#if ios}
		<div class="glass-settings">
			<SwitchField
				title={t("settings.app.appearance.nativeGlass")}
				description={t(
					"settings.app.appearance.nativeGlassDescription",
				)}
				bind:checked={
					() => nativeGlass, (checked) => void setNativeGlass(checked)
				}
				disabled={!preferencesLoaded() || busy}
				busy={glassBusy}
				class="p-3"
			/>
			<p class="help" role="status">
				{t(`settings.app.appearance.${dockStatus}`)}
			</p>
			{#if glassFailed}<p class="delete" role="alert">
					{t("settings.setting.errors.saveFailed")}
				</p>{/if}
		</div>
	{/if}
	<fieldset disabled={!preferencesLoaded() || busy || glassBusy}>
		<legend class="sr-only">{t("settings.app.appearance.title")}</legend>
		<div class="preview" style={previewStyle}>
			<span class="preview-swatch" aria-hidden="true"></span>
			<div class="min-w-0 wrap-anywhere">
				<p class="text-xs">{t("settings.app.appearance.preview")}</p>
				<strong class="text-sm">
					{name.trim() ||
						t(`settings.app.appearance.presets.${draft.preset}`)}
				</strong>
			</div>
		</div>
		<h3>{t("settings.app.appearance.presetLabel")}</h3>
		<div
			class="presets"
			role="group"
			aria-label={t("settings.app.appearance.presetLabel")}
		>
			{#each APPEARANCE_PRESETS as preset (preset)}
				<button
					type="button"
					class="preset"
					aria-pressed={draft.preset === preset}
					onclick={() => choose(preset)}
				>
					<span
						class="sample"
						style:background={preset === "custom"
							? colors.background
							: PRESET_COLORS[preset].background}
						><span
							style:background={preset === "custom"
								? colors.accent
								: PRESET_COLORS[preset].accent}
						></span></span
					>
					<span>{t(`settings.app.appearance.presets.${preset}`)}</span
					>
					{#if draft.preset === preset}<span
							class="selected-mark"
							aria-hidden="true">✓</span
						>{/if}
				</button>
			{/each}
		</div>
		<details>
			<summary>{t("settings.app.appearance.editPalette")}</summary>
			<div class="colour-list">
				{#each fields as field (field)}
					<div class="colour-row">
						<label for={`theme-${field}`}
							>{t(`settings.app.appearance.${field}`)}</label
						>
						<span class="hex">{colors[field].toUpperCase()}</span>
						<input
							id={`theme-${field}`}
							type="color"
							value={colors[field]}
							oninput={(event) =>
								paint(field, event.currentTarget.value)}
						/>
					</div>
				{/each}
			</div>
		</details>
		<h3>{t("settings.app.appearance.savedThemes")}</h3>
		{#if draft.savedThemes.length}
			<div class="saved-list">
				{#each draft.savedThemes as theme (theme.id)}
					<button
						type="button"
						class="saved-row"
						aria-pressed={draft.activeThemeId === theme.id}
						onclick={() => select(theme.id)}
						><span
							class="sample"
							style:background={theme.background}
							><span style:background={theme.accent}></span></span
						><span class="name">{theme.name}</span
						>{#if draft.activeThemeId === theme.id}<span
								aria-hidden="true">✓</span
							>{/if}</button
					>
				{/each}
			</div>
		{:else}<p class="help">
				{t("settings.app.appearance.noSavedThemes")}
			</p>{/if}
		<details>
			<summary>{t("settings.app.appearance.themeName")}</summary>
			<label class="sr-only" for="theme-name"
				>{t("settings.app.appearance.themeName")}</label
			>
			<p class="help">
				{t(
					!active && draft.savedThemes.length >= SAVED_THEME_LIMIT
						? "settings.app.appearance.themeLimit"
						: "settings.app.appearance.saveNamedHelp",
				)}
			</p>
			<input
				class="name-input"
				id="theme-name"
				type="text"
				maxlength="32"
				bind:value={name}
				placeholder={t("settings.app.appearance.themeNamePlaceholder")}
			/>
			<div class="actions">
				<button
					type="button"
					class="secondary"
					disabled={!name.trim() ||
						(!active &&
							draft.savedThemes.length >= SAVED_THEME_LIMIT)}
					onclick={() => void saveNamed()}
					>{t(
						active
							? "settings.app.appearance.updateTheme"
							: "settings.app.appearance.saveTheme",
					)}</button
				>
				{#if active}<button
						type="button"
						class="secondary"
						disabled={!name.trim() ||
							draft.savedThemes.length >= SAVED_THEME_LIMIT}
						onclick={() => void saveNamed(true)}
						>{t("settings.app.appearance.saveCopy")}</button
					><button
						type="button"
						class="delete"
						onclick={() => void deleteActive()}
						>{t(
							confirmDelete
								? "settings.app.appearance.confirmDelete"
								: "common.actions.delete",
						)}</button
					>{/if}
			</div>
		</details>
		{#if dirty}
			<div class="actions footer">
				<button type="button" class="secondary" onclick={cancel}
					>{t("settings.app.appearance.discard")}</button
				>
				<button
					type="button"
					class="primary"
					onclick={() => void commit(draft)}
					>{t("settings.app.appearance.apply")}</button
				>
			</div>
		{/if}
		{#if lastSave}
			<button
				type="button"
				class="secondary"
				disabled={!canUndo}
				onclick={() => void undo()}
				>{t("settings.app.appearance.undo")}</button
			>
		{/if}
		{#if busy}<p role="status">
				{t("settings.app.appearance.saving")}
			</p>{:else if failure}<p role="alert" class="delete">
				{t(`settings.app.appearance.${failure}`)}
			</p>{:else if saved}<p role="status">
				{t(`settings.app.appearance.${saved}`)}
			</p>{/if}
	</fieldset>
	<DisplayBackup
		disabled={busy || glassBusy || dirty || name !== (active?.name ?? "")}
	/>
	<ThemeBackup
		disabled={busy || glassBusy || dirty || name !== (active?.name ?? "")}
	/>
</section>

<style lang="postcss">
	@reference "$layout";

	.studio {
		@apply grid min-w-0 gap-3;
	}
	.intro h2 {
		@apply text-xl font-bold tracking-tight;
	}
	.intro p,
	.help {
		@apply text-sm text-muted-foreground;
	}
	.glass-settings .help {
		@apply mx-3 mt-1;
	}
	fieldset {
		@apply grid min-w-0 gap-2 border-0 p-0 disabled:opacity-65;
	}
	h3 {
		@apply mt-2 text-sm font-semibold;
	}
	.preview {
		@apply flex items-center gap-2 rounded-lg border border-border bg-background p-2 text-foreground;
		border-inline-end: 0.5rem solid var(--glass-surface);
	}
	.preview-swatch {
		@apply size-9 shrink-0 rounded-lg bg-primary;
	}
	.presets {
		@apply grid grid-cols-2 gap-1.5 max-[300px]:grid-cols-1;
	}
	button {
		@apply min-h-11 cursor-pointer rounded-lg text-center text-sm font-medium hover:brightness-110 active:brightness-90 disabled:cursor-not-allowed disabled:opacity-50;
	}
	button:focus-visible,
	summary:focus-visible,
	input:focus-visible {
		@apply outline-2 outline-offset-2 outline-focus-ring;
	}
	.preset,
	.saved-row {
		@apply flex min-w-0 items-center gap-2 border border-border bg-card px-2 py-1.5 text-start wrap-anywhere text-card-foreground;
	}
	.preset[aria-pressed="true"],
	.saved-row[aria-pressed="true"] {
		border-color: var(--accent-text);
	}
	.sample {
		@apply grid size-6 shrink-0 place-items-center rounded-md border border-border;
	}
	.sample > span {
		@apply size-3 rounded-sm;
	}
	.selected-mark {
		@apply ms-auto;
	}
	.colour-list,
	.saved-list {
		@apply grid overflow-hidden rounded-lg border border-border bg-card;
	}
	.colour-row {
		@apply flex min-h-11 items-center gap-2 px-2;
	}
	.colour-row + .colour-row,
	.saved-row + .saved-row {
		border-top: 1px solid var(--border);
	}
	.colour-row label {
		@apply flex-1 text-sm;
	}
	.hex {
		@apply font-mono text-xs text-muted-foreground;
	}
	input[type="color"] {
		@apply size-11 shrink-0 cursor-pointer border-0 bg-transparent p-1.5;
	}
	.saved-row {
		@apply rounded-none border-0;
	}
	.saved-row .name {
		@apply flex-1 wrap-anywhere;
	}
	summary {
		@apply min-h-11 cursor-pointer py-3 text-sm;
	}
	details .help,
	details .name-input {
		@apply mb-2;
	}
	.name-input {
		@apply min-h-11 w-full min-w-0 rounded-lg border border-border bg-card px-3 py-2 text-base text-card-foreground;
	}
	.actions {
		@apply flex flex-wrap gap-2;
	}
	.actions button {
		@apply flex-1 px-3 py-2;
	}
	.secondary {
		@apply bg-secondary text-secondary-foreground;
	}
	.primary {
		@apply bg-primary text-primary-foreground;
	}
	.delete {
		@apply text-destructive;
	}
	.footer {
		@apply mt-1.5;
	}
</style>
