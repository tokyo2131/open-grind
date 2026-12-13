<script lang="ts">
	import { preferencesLoaded, preferencesSnapshot, setPreferences } from "#lib/app-data/preferences.svelte.ts";
	import { t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { type Appearance, APPEARANCE_PRESETS, appearanceForPreset, type AppearancePreset, colorsOf, DEFAULT_APPEARANCE, editColors, PRESET_COLORS, removeTheme, selectSavedTheme, storeTheme, type ThemeColors, themeTokens } from "#lib/theme/appearance.ts";

	const ios = currentPlatform() === "ios";
	let draft = $state<Appearance>({ ...DEFAULT_APPEARANCE, savedThemes: [] });
	let dirty = $state(false);
	let busy = $state(false);
	let failed = $state(false);
	let saved = $state(false);
	let name = $state("");
	let confirmDelete = $state(false);
	const colors = $derived(colorsOf(draft));
	const active = $derived(draft.savedThemes.find((theme) => theme.id === draft.activeThemeId));
	const tokens = $derived(themeTokens(colors));
	const previewStyle = $derived(Object.entries(tokens).map(([key, value]) => `${key}:${value}`).join(";"));
	const fields = ["accent", "background", "glass"] as const;

	function clone(value: Appearance): Appearance {
		return { ...value, savedThemes: value.savedThemes.map((theme) => ({ ...theme })) };
	}
	$effect(() => {
		const current = preferencesSnapshot().appearance;
		if (!preferencesLoaded() || dirty || busy) return;
		draft = clone(current);
		name = current.savedThemes.find((theme) => theme.id === current.activeThemeId)?.name ?? "";
	});
	function update(next: Appearance) {
		dirty = true; saved = false; failed = false; confirmDelete = false;
		draft = next;
	}
	function choose(preset: AppearancePreset) {
		update(preset === "custom" ? { ...editColors(draft, {}), activeThemeId: null } : appearanceForPreset(preset, draft));
		name = "";
	}
	function paint(field: keyof ThemeColors, value: string) {
		if (!/^#[0-9a-f]{6}$/i.test(value)) return;
		update(editColors(draft, { [field]: value }));
	}
	function select(id: string) {
		const theme = draft.savedThemes.find((entry) => entry.id === id);
		if (!theme) return;
		update(selectSavedTheme(draft, theme)); name = theme.name;
	}
	async function commit(next: Appearance) {
		if (busy || !preferencesLoaded()) return;
		busy = true; saved = false; failed = false;
		try {
			await setPreferences({ appearance: clone(next) });
			draft = clone(next); dirty = false; saved = true;
		} catch { failed = true; }
		finally { busy = false; }
	}
	async function saveNamed(asNew = false) {
		const title = name.trim();
		if (!title || busy || (!active || asNew) && draft.savedThemes.length >= 24) return;
		const id = !asNew && active ? active.id : crypto.randomUUID();
		const next = storeTheme(draft, { id, name: title, ...colors });
		await commit(next);
	}
	function cancel() {
		draft = clone(preferencesSnapshot().appearance);
		name = draft.savedThemes.find((theme) => theme.id === draft.activeThemeId)?.name ?? "";
		dirty = false; failed = false; saved = false; confirmDelete = false;
	}
	async function deleteActive() {
		if (!active) return;
		if (!confirmDelete) { confirmDelete = true; return; }
		const next = removeTheme(draft, active.id);
		confirmDelete = false; name = ""; await commit(next);
	}
</script>

<section class="studio" data-slot="appearance" aria-labelledby="theme-title">
	<div class="intro">
		<h2 id="theme-title">{t("settings.app.appearance.title")}</h2>
		<p>{t("settings.app.appearance.description")}</p>
	</div>
	<fieldset disabled={!preferencesLoaded() || busy}>
		<legend class="sr-only">{t("settings.app.appearance.title")}</legend>
		<div class="preview" style={previewStyle} aria-label={t("settings.app.appearance.preview")}>
			<div class="preview-heading"><span>{t("settings.app.appearance.preview")}</span><span class="preview-dot"></span></div>
			<div class="preview-card"><span class="preview-swatch"></span><div><strong>{name.trim() || t(`settings.app.appearance.presets.${draft.preset}`)}</strong><small>{colors.background.toUpperCase()}</small></div></div>
			<div class="preview-dock" aria-hidden="true">
				<span class="preview-selected"><svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg></span>
				<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="m17 7-3 7-7 3 3-7Z"/></svg></span>
				<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20 4 12C-1 6 6 1 12 7c6-6 13-1 8 5Z"/></svg></span>
				<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3C6.5 3 3 6 3 10c0 2 1 3.5 2 4.5L4 19l5-1.5c1 .3 2 .5 3 .5 5.5 0 9-3 9-7.5S17.5 3 12 3Z"/></svg></span>
			</div>
		</div>
		<h3>{t("settings.app.appearance.presetLabel")}</h3>
		<div class="presets" role="group" aria-label={t("settings.app.appearance.presetLabel")}>
			{#each APPEARANCE_PRESETS as preset (preset)}
				<button type="button" class="preset" aria-pressed={draft.preset === preset} onclick={() => choose(preset)}>
					<span class="sample" style:background={preset === "custom" ? colors.background : PRESET_COLORS[preset].background}><span style:background={preset === "custom" ? colors.accent : PRESET_COLORS[preset].accent}></span></span>
					<span>{t(`settings.app.appearance.presets.${preset}`)}</span>
					{#if draft.preset === preset}<span class="selected-mark" aria-hidden="true">✓</span>{/if}
				</button>
			{/each}
		</div>
		<h3>{t("settings.app.appearance.colours")}</h3>
		<div class="colour-list">
			{#each fields as field (field)}
				<div class="colour-row">
					<label for={`theme-${field}`}>{t(`settings.app.appearance.${field}`)}</label>
					<span class="hex">{colors[field].toUpperCase()}</span>
					<input id={`theme-${field}`} type="color" value={colors[field]} oninput={(event) => paint(field, event.currentTarget.value)} />
				</div>
			{/each}
		</div>
		<h3>{t("settings.app.appearance.savedThemes")}</h3>
		{#if draft.savedThemes.length}
			<div class="saved-list">
				{#each draft.savedThemes as theme (theme.id)}
					<button type="button" class="saved-row" aria-pressed={draft.activeThemeId === theme.id} onclick={() => select(theme.id)}><span class="sample" style:background={theme.background}><span style:background={theme.accent}></span></span><span class="name">{theme.name}</span>{#if draft.activeThemeId === theme.id}<span aria-hidden="true">✓</span>{/if}</button>
				{/each}
			</div>
		{:else}<p class="help">{t("settings.app.appearance.noSavedThemes")}</p>{/if}
		<label class="name-label" for="theme-name">{t("settings.app.appearance.themeName")}</label>
		<input class="name-input" id="theme-name" type="text" maxlength="32" bind:value={name} placeholder={t("settings.app.appearance.themeNamePlaceholder")} />
		<div class="actions">
			<button type="button" class="secondary" disabled={!name.trim() || (!active && draft.savedThemes.length >= 24)} onclick={() => void saveNamed()}>{t(active ? "settings.app.appearance.updateTheme" : "settings.app.appearance.saveTheme")}</button>
			{#if active}<button type="button" class="secondary" disabled={!name.trim() || draft.savedThemes.length >= 24} onclick={() => void saveNamed(true)}>{t("settings.app.appearance.saveCopy")}</button><button type="button" class="delete" onclick={() => void deleteActive()}>{t(confirmDelete ? "settings.app.appearance.confirmDelete" : "common.actions.delete")}</button>{/if}
		</div>
		{#if ios}
			<label class="native-row"><span><strong>{t("settings.app.appearance.nativeGlass")}</strong><small>{t("settings.app.appearance.nativeGlassDescription")}</small></span><input type="checkbox" role="switch" checked={draft.nativeGlass} onchange={(event) => update({ ...draft, nativeGlass: event.currentTarget.checked })} /></label>
		{/if}
		<div class="actions footer">
			<button type="button" class="secondary" disabled={!dirty} onclick={cancel}>{t("common.actions.cancel")}</button>
			<button type="button" class="primary" disabled={!dirty} onclick={() => void commit(draft)}>{t("settings.app.appearance.apply")}</button>
		</div>
		{#if busy}<p role="status">{t("settings.app.appearance.saving")}</p>{:else if failed}<p role="alert" class="delete">{t("settings.app.appearance.saveFailed")}</p>{:else if saved}<p role="status">{t("settings.app.appearance.applied")}</p>{/if}
	</fieldset>
</section>

<style>
	.studio { display: grid; gap: 1rem; min-width: 0; font-family: -apple-system, BlinkMacSystemFont, system-ui, sans-serif; }
	.intro h2 { font-size: 1.25rem; font-weight: 700; letter-spacing: -0.025em; }
	.intro p, .help, .native-row small { color: var(--muted-foreground); font-size: .8125rem; line-height: 1.45; }
	fieldset { display: grid; gap: .7rem; min-width: 0; border: 0; padding: 0; }
	fieldset:disabled { opacity: .65; }
	h3 { font-size: .8rem; font-weight: 650; margin-top: .65rem; color: var(--foreground); }
	.preview { background: var(--background); color: var(--foreground); padding: 1rem; border-radius: 22px; border: 1px solid var(--border); display: grid; gap: .8rem; }
	.preview-heading { display: flex; justify-content: space-between; font-size: .75rem; font-weight: 600; }
	.preview-dot { background: var(--accent-text); border-radius: 50%; width: 7px; height: 7px; align-self: center; }
	.preview-card { display:flex; gap: 12px; align-items:center; background:var(--card); color:var(--card-foreground); border-radius: 12px; padding: 12px; min-width:0; }
	.preview-card strong { display:block; font-size:.9rem; overflow-wrap:anywhere; }
	.preview-card small { display:block; color:var(--card-foreground); font-size:.72rem; }
	.preview-swatch { flex:none; width:46px; height:46px; border-radius:12px; background:var(--primary); }
	.preview-dock { display:flex; padding:4px; background:var(--glass-surface); border:1px solid var(--border); border-radius:100px; gap:3px; }
	.preview-dock span { flex:1; display:grid; place-items:center; min-height:42px; border-radius:100px; color:var(--foreground); }
	.preview-dock svg { width:22px; height:22px; }
	.preview-dock .preview-selected { background:var(--secondary); color:var(--accent-text); }
	.presets { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
	button { cursor:pointer; min-height:44px; border-radius:10px; font-size:.8rem; font-weight:550; text-align:center; }
	button:disabled { opacity:.5; cursor:not-allowed; }
	button:focus-visible, input:focus-visible { outline:2px solid var(--focus-ring); outline-offset:2px; }
	.preset, .saved-row { display:flex; align-items:center; gap:8px; padding:6px 9px; border:1px solid var(--border); background:var(--card); color:var(--card-foreground); text-align:left; min-width:0; overflow-wrap:anywhere; }
	.preset[aria-pressed="true"], .saved-row[aria-pressed="true"] { border-color:var(--accent-text); }
	.sample { display:grid; place-items:center; flex:none; width:26px; height:26px; border:1px solid #8888; border-radius:8px; }
	.sample > span { width:12px; height:12px; border-radius:4px; }
	.selected-mark { margin-inline-start:auto; }
	.colour-list, .saved-list { display:grid; border:1px solid var(--border); border-radius:13px; background:var(--card); overflow:hidden; }
	.colour-row { display:flex; align-items:center; gap:10px; padding:4px 10px; min-height:52px; }
	.colour-row + .colour-row, .saved-row + .saved-row { border-top:1px solid var(--border); }
	.colour-row label { flex:1; font-size:.86rem; }
	.hex { font: .72rem ui-monospace, monospace; color:var(--muted-foreground); }
	input[type="color"] { cursor:pointer; width:44px; height:44px; padding:6px; border:0; background:transparent; flex:none; }
	.saved-row { border:0; border-radius:0; }
	.saved-row .name { flex:1; overflow-wrap:anywhere; }
	.name-label { font-size:.8rem; font-weight:550; }
	.name-input { min-width:0; width:100%; min-height:44px; padding:8px 12px; background:var(--card); color:var(--card-foreground); border:1px solid var(--border); border-radius:10px; font-size:16px; }
	.actions { display:flex; flex-wrap:wrap; gap:8px; }
	.actions button { flex:1; padding:8px 12px; }
	.secondary { background:var(--secondary); color:var(--secondary-foreground); }
	.primary { background:var(--primary); color:var(--primary-foreground); }
	.delete { color:var(--destructive); }
	.native-row { display:flex; align-items:center; gap:12px; padding:12px 0; border-top:1px solid var(--border); border-bottom:1px solid var(--border); cursor:pointer; }
	.native-row span { flex:1; min-width:0; }
	.native-row strong, .native-row small { display:block; }
	.native-row strong { font-size:.85rem; }
	.native-row input { flex:none; width:24px; height:24px; accent-color:var(--accent-text); }
	.footer { margin-top:6px; }
	@media (max-width:300px) { .presets { grid-template-columns:1fr; } .colour-row { gap:4px; padding-inline:6px; } }
</style>
