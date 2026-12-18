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
	import {
		DISPLAY_BACKUP_MAX_CHARS,
		displayBackupPatch,
		exportDisplayBackup,
		parseDisplayBackup,
	} from "#lib/theme/display-backup.ts";
	import DisplayBackupShare from "./DisplayBackupShare.svelte";

	let { disabled }: { disabled: boolean } = $props();
	type Preview = {
		incoming: ReturnType<typeof parseDisplayBackup>;
		before: string;
		epoch: number;
	};
	type Feedback =
		| "invalid"
		| "copied"
		| "copyFailed"
		| "restored"
		| "restoreFailed"
		| "changed";
	let input = $state("");
	let review = $state.raw<Preview | null>(null);
	let feedback = $state<Feedback | null>(null);
	let busy = $state(false);
	let mounted = true;
	let editor: HTMLTextAreaElement;
	const ready = $derived(!disabled && preferencesLoaded());

	function clear() {
		input = "";
		review = null;
		feedback = null;
	}
	$effect(() => registerAccountCache({ reset: clear }));
	onDestroy(() => {
		mounted = false;
	});

	function preview(source = input) {
		review = null;
		feedback = null;
		try {
			review = {
				incoming: parseDisplayBackup(source),
				before: exportDisplayBackup(preferencesSnapshot()),
				epoch: accountEpoch(),
			};
		} catch {
			feedback = "invalid";
		}
	}

	async function importFile(event: Event) {
		const picker = event.currentTarget as HTMLInputElement;
		const file = picker.files?.[0];
		picker.value = "";
		if (!file || !ready || busy) return;
		clear();
		const epoch = accountEpoch();
		const current = () => mounted && ready && isAccountEpochCurrent(epoch);
		busy = true;
		try {
			if (file.size > DISPLAY_BACKUP_MAX_CHARS) throw new RangeError();
			const source = await file.text();
			if (!current()) return;
			preview(source);
			if (review) input = source;
		} catch {
			if (current()) feedback = "invalid";
		} finally {
			busy = false;
		}
	}

	async function copy() {
		if (!ready || busy) return;
		const epoch = accountEpoch();
		busy = true;
		feedback = null;
		let result: Feedback = "copied";
		try {
			await copyText(exportDisplayBackup(preferencesSnapshot()));
		} catch {
			result = "copyFailed";
		} finally {
			busy = false;
			if (mounted && isAccountEpochCurrent(epoch)) feedback = result;
		}
	}

	class PreviewChanged extends Error {}
	async function confirm() {
		if (!ready || busy || !review) return;
		const staged = review;
		const current = () => mounted && isAccountEpochCurrent(staged.epoch);
		const focus = document.activeElement;
		busy = true;
		feedback = null;
		let result: Feedback = "restored";
		try {
			await updatePreferences((saved) => {
				if (
					!current() ||
					!ready ||
					staged !== review ||
					exportDisplayBackup(saved) !== staged.before
				)
					throw new PreviewChanged();
				return displayBackupPatch(saved, staged.incoming);
			});
			if (!current()) return;
			clear();
		} catch (error) {
			if (!current()) return;
			if (error instanceof PreviewChanged) {
				review = null;
				result = "changed";
			} else result = "restoreFailed";
		} finally {
			busy = false;
			await tick();
			if (current()) {
				feedback = result;
				if (
					!review &&
					(document.activeElement === focus ||
						document.activeElement === document.body)
				)
					editor?.focus();
			}
		}
	}
</script>

<details class="min-w-0 rounded-xl border border-border p-3">
	<summary class="min-h-11 cursor-pointer content-center font-semibold"
		>{t("settings.app.displayBackup.title")}</summary
	>
	<p class="text-sm text-muted-foreground" id="display-backup-help">
		{t("settings.app.displayBackup.help")}
	</p>
	{#if disabled}
		<p class="mt-2 text-sm text-muted-foreground">
			{t("settings.app.appearance.backup.finishDraft")}
		</p>
	{/if}
	<fieldset class="mt-3 grid min-w-0 gap-2" disabled={!ready || busy}>
		<legend class="sr-only">{t("settings.app.displayBackup.title")}</legend>
		<button
			class="min-h-11 rounded-lg border border-border px-3 text-sm font-semibold"
			type="button"
			onclick={() => void copy()}
			>{t("settings.app.displayBackup.copy")}</button
		>
		<DisplayBackupShare disabled={!ready || busy} />
		<label for="display-backup-file" class="text-sm"
			>{t("settings.app.displayBackup.chooseFile")}</label
		>
		<input
			id="display-backup-file"
			type="file"
			accept=".json,application/json"
			class="w-full min-w-0 text-sm file:mr-2 file:min-h-11 file:rounded-lg file:border file:border-border file:px-3"
			onchange={(event) => void importFile(event)}
		/>
		<label for="display-backup-json" class="text-sm"
			>{t("settings.app.displayBackup.source")}</label
		>
		<textarea
			id="display-backup-json"
			rows="4"
			maxlength={DISPLAY_BACKUP_MAX_CHARS}
			class="w-full resize-y rounded-lg border border-border bg-background p-2 font-mono text-base"
			aria-describedby="display-backup-help"
			autocapitalize="none"
			spellcheck={false}
			bind:this={editor}
			bind:value={input}
			oninput={() => {
				review = null;
				feedback = null;
			}}
		></textarea>
		<button
			class="min-h-11 rounded-lg border border-border px-3 text-sm font-semibold disabled:opacity-50"
			type="button"
			disabled={!input.trim()}
			onclick={() => preview()}
			>{t("settings.app.displayBackup.preview")}</button
		>
		{#if review}
			{@const { mode, units, palette } = review.incoming}
			<dl
				aria-label={t("settings.app.displayBackup.review")}
				class="grid grid-cols-2 gap-2 text-sm"
			>
				<dt>{t("settings.app.quickAppearance.title")}</dt>
				<dd>{t(`settings.app.quickAppearance.${mode}`)}</dd>
				<dt>{t("settings.app.units.title")}</dt>
				<dd>{t(`settings.app.units.${units}`)}</dd>
				<dt>{t("settings.app.displayBackup.palette")}</dt>
				<dd>
					{t(`settings.app.appearance.presets.${palette.preset}`)}
				</dd>
				{#if review.incoming.version === 2}
					<dt>{t("settings.app.hapticFeedback.title")}</dt>
					<dd>
						{t(
							review.incoming.hapticFeedback
								? "settings.app.displayBackup.hapticsOn"
								: "settings.app.displayBackup.hapticsOff",
						)}
					</dd>
				{/if}
				{#if palette.preset === "custom"}
					<dt>{t("settings.app.appearance.colours")}</dt>
					<dd class="flex flex-wrap gap-2 font-mono">
						{palette.background}
						{palette.accent}
						{palette.glass}
					</dd>
				{/if}
			</dl>
			<button
				class="min-h-11 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground"
				type="button"
				onclick={() => void confirm()}
				>{t("settings.app.displayBackup.confirm")}</button
			>
		{/if}
	</fieldset>
	{#if feedback}
		<p
			class="mt-2 text-sm"
			role={feedback === "invalid" ||
			feedback === "restoreFailed" ||
			feedback === "copyFailed"
				? "alert"
				: "status"}
		>
			{t(`settings.app.displayBackup.${feedback}`)}
		</p>
	{/if}
</details>
