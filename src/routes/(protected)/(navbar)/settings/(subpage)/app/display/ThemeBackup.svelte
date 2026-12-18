<script lang="ts">
	import { onDestroy, tick } from "svelte";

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
	import { t } from "#lib/i18n/index.ts";
	import { copyText } from "#lib/platform/clipboard.ts";
	import { SAVED_THEME_LIMIT } from "#lib/theme/appearance.ts";
	import {
		exportThemeBackup,
		mergeThemeBackup,
		newBackupThemes,
		parseThemeBackup,
		THEME_BACKUP_MAX_CHARS,
	} from "#lib/theme/theme-backup.ts";

	let { disabled }: { disabled: boolean } = $props();
	type Backup = ReturnType<typeof parseThemeBackup>;
	type Feedback =
		| "invalid"
		| "copied"
		| "copyFailed"
		| "imported"
		| "importFailed"
		| "changed";
	let input = $state("");
	let parsed = $state.raw<Backup | null>(null);
	let feedback = $state<Feedback | null>(null);
	let busy = $state(false);
	let copying = $state(false);
	let editor: HTMLTextAreaElement;
	let mounted = true;
	const themes = $derived(preferencesSnapshot().appearance.savedThemes);
	const ready = $derived(!disabled && preferencesLoaded());
	const additions = $derived(parsed ? newBackupThemes(themes, parsed) : []);
	const full = $derived(themes.length + additions.length > SAVED_THEME_LIMIT);

	onDestroy(() => {
		mounted = false;
	});
	$effect(() =>
		registerAccountCache({
			reset: () => {
				input = "";
				parsed = null;
				feedback = null;
			},
		}),
	);

	function preview() {
		try {
			parsed = parseThemeBackup(input);
			feedback = null;
		} catch {
			parsed = null;
			feedback = "invalid";
		}
	}

	async function copy() {
		if (!ready || themes.length === 0 || copying) return;
		const epoch = accountEpoch();
		copying = true;
		feedback = null;
		try {
			await copyText(exportThemeBackup(themes));
			if (mounted && isAccountEpochCurrent(epoch)) feedback = "copied";
		} catch {
			if (mounted && isAccountEpochCurrent(epoch))
				feedback = "copyFailed";
		} finally {
			copying = false;
		}
	}

	class ImportChangedError extends Error {}
	async function confirm() {
		if (!ready || busy || !parsed || additions.length === 0 || full) return;
		const incoming = parsed;
		const expected = JSON.stringify(themes);
		const epoch = accountEpoch();
		const current = () => mounted && isAccountEpochCurrent(epoch);
		const focusedAtConfirmation = document.activeElement;
		let result: Feedback | null = null;
		busy = true;
		feedback = null;
		try {
			await updatePreferences(({ appearance }) => {
				if (
					!current() ||
					!ready ||
					JSON.stringify(appearance.savedThemes) !== expected
				)
					throw new ImportChangedError();
				return {
					appearance: {
						...appearance,
						savedThemes: mergeThemeBackup(
							appearance.savedThemes,
							incoming,
						),
					},
				};
			});
			if (!current()) return;
			input = "";
			parsed = null;
			result = "imported";
		} catch (error) {
			if (!current()) return;
			if (error instanceof ImportChangedError) {
				parsed = null;
				result = "changed";
			} else result = "importFailed";
		} finally {
			busy = false;
			if (current() && !parsed) {
				await tick();
				// Restore focus after the form is re-enabled, without stealing
				// it if someone moved to a different control during the write.
				if (
					current() &&
					(document.activeElement === focusedAtConfirmation ||
						document.activeElement === document.body)
				)
					editor?.focus();
			}
			if (current()) feedback = result;
		}
	}
</script>

<details>
	<summary>{t("settings.app.appearance.backup.title")}</summary>
	<p class="help" id="theme-backup-help">
		{t("settings.app.appearance.backup.help")}
	</p>
	{#if disabled}<p class="help">
			{t("settings.app.appearance.backup.finishDraft")}
		</p>{/if}
	<fieldset disabled={!ready || busy || copying}>
		<legend class="sr-only"
			>{t("settings.app.appearance.backup.title")}</legend
		>
		<button
			type="button"
			disabled={!themes.length}
			onclick={() => void copy()}
		>
			{t("settings.app.appearance.backup.copy")}
		</button>
		<label for="theme-backup-json"
			>{t("settings.app.appearance.backup.source")}</label
		>
		<textarea
			id="theme-backup-json"
			rows="4"
			maxlength={THEME_BACKUP_MAX_CHARS}
			aria-describedby="theme-backup-help"
			autocapitalize="none"
			spellcheck={false}
			bind:this={editor}
			bind:value={input}
			oninput={() => {
				parsed = null;
				feedback = null;
			}}
		></textarea>
		<button type="button" disabled={!input.trim()} onclick={preview}>
			{t("settings.app.appearance.backup.preview")}
		</button>
		{#if parsed}
			{#if full}
				<p role="status">{t("settings.app.appearance.backup.full")}</p>
			{:else if additions.length === 0}
				<p role="status">{t("settings.app.appearance.backup.noNew")}</p>
			{:else}
				<p role="status">
					{t("settings.app.appearance.backup.previewHelp")}
				</p>
				<ul>
					{#each additions as theme (JSON.stringify(theme))}
						<li>
							<strong>{theme.name}</strong>
							<small
								>{theme.background} / {theme.accent} / {theme.glass}</small
							>
						</li>
					{/each}
				</ul>
				<button
					class="confirm"
					type="button"
					onclick={() => void confirm()}
				>
					{t("settings.app.appearance.backup.confirm")}
				</button>
			{/if}
		{/if}
	</fieldset>
	{#if busy}<p role="status">
			{t("settings.app.appearance.backup.importing")}
		</p>{/if}
	{#if feedback}
		{#if feedback === "copied" || feedback === "imported"}
			<p role="status">
				{t(`settings.app.appearance.backup.${feedback}`)}
			</p>
		{:else}
			<p role="alert">
				{t(`settings.app.appearance.backup.${feedback}`)}
			</p>
		{/if}
	{/if}
</details>

<style lang="postcss">
	@reference "$layout";

	summary {
		@apply min-h-11 cursor-pointer py-3 text-sm;
	}
	fieldset {
		@apply grid min-w-0 gap-2 border-0 p-0 pt-2;
	}
	.help,
	small {
		@apply text-sm text-muted-foreground;
	}
	label {
		@apply text-sm font-medium;
	}
	textarea {
		@apply w-full min-w-0 rounded-lg border border-border bg-card p-3 font-mono text-base text-card-foreground;
	}
	button {
		@apply min-h-11 rounded-lg bg-secondary p-2 text-sm font-medium text-secondary-foreground disabled:opacity-50;
	}
	button.confirm {
		@apply bg-primary text-primary-foreground;
	}
	button:focus-visible,
	summary:focus-visible,
	textarea:focus-visible {
		@apply outline-2 outline-offset-2 outline-focus-ring;
	}
	ul {
		@apply grid gap-2;
	}
	li {
		@apply grid min-w-0 gap-0.5 rounded-lg border border-border p-2 text-sm wrap-anywhere;
	}
</style>
