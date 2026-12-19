<script lang="ts">
	import { page } from "$app/state";
	import { onDestroy } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import {
		BACKUP_LIMIT,
		backupPatch,
		exportPortableBackup,
		parsePortableBackup,
		type PortableBackup,
	} from "#lib/app-data/portable-backup.ts";
	import {
		preferencesLoaded,
		preferencesSnapshot,
		updatePreferences,
	} from "#lib/app-data/preferences.svelte.ts";
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";

	const owner = $derived(page.data.ourProfileId as number);
	let personal = $state(false);
	let input = $state("");
	let exported = $state("");
	let preview = $state<{
		value: PortableBackup;
		before: string;
		epoch: number;
	} | null>(null);
	let message = $state("");
	let error = $state(false);
	let busy = $state(false);
	let mounted = true;
	const id = $props.id();
	const ready = $derived(preferencesLoaded() && owner > 0 && !busy);
	function clear() {
		input = "";
		exported = "";
		preview = null;
		message = "";
		personal = false;
	}
	onDestroy(() => {
		mounted = false;
		clear();
	});
	$effect(() => registerAccountCache({ reset: clear }));
	function fail() {
		error = true;
		message = t("settings.app.portableBackup.invalid");
	}
	function exportData() {
		if (!ready) return;
		try {
			exported = exportPortableBackup(
				preferencesSnapshot(),
				owner,
				personal,
			);
			message = "";
			error = false;
		} catch {
			fail();
		}
	}
	function review() {
		if (!ready) return;
		preview = null;
		message = "";
		error = false;
		try {
			preview = {
				value: parsePortableBackup(input, owner),
				before: exportPortableBackup(
					preferencesSnapshot(),
					owner,
					true,
				),
				epoch: accountEpoch(),
			};
		} catch {
			fail();
		}
	}
	async function importFile(event: Event) {
		const picker = event.currentTarget as HTMLInputElement;
		const file = picker.files?.[0];
		picker.value = "";
		if (!file || !ready) return;
		const epoch = accountEpoch();
		const previousOwner = owner;
		busy = true;
		try {
			if (file.size > BACKUP_LIMIT) throw new RangeError();
			const content = await file.text();
			if (
				!mounted ||
				!isAccountEpochCurrent(epoch) ||
				owner !== previousOwner
			)
				return;
			input = content;
			preview = null;
		} catch {
			if (mounted && isAccountEpochCurrent(epoch)) fail();
		} finally {
			busy = false;
		}
	}
	async function restore() {
		if (!preview || !ready) return;
		const staged = preview;
		const current = () =>
			mounted &&
			isAccountEpochCurrent(staged.epoch) &&
			owner === staged.value.owner;
		busy = true;
		try {
			await updatePreferences((saved) => {
				if (
					!current() ||
					staged !== preview ||
					exportPortableBackup(saved, owner, true) !== staged.before
				)
					throw new Error("Changed");
				return backupPatch(saved, staged.value);
			}, current);
			if (current()) {
				clear();
				message = t("settings.app.portableBackup.restored");
				error = false;
			}
		} catch {
			if (current()) fail();
		} finally {
			busy = false;
		}
	}
	async function share() {
		if (!ready || !exported) return;
		const data = {
			files: [
				new File([exported], "nightgilt-backup.json", {
					type: "application/json",
				}),
			],
		};
		try {
			if (navigator.canShare?.(data)) await navigator.share(data);
			else throw new Error();
		} catch (e) {
			if (!(e instanceof DOMException && e.name === "AbortError")) fail();
		}
	}
</script>

<details
	data-slot="portable-backup"
	class="rounded-xl border border-border p-3"
>
	<summary class="min-h-11 cursor-pointer content-center font-semibold"
		>{t("settings.app.portableBackup.title")}</summary
	>
	<p class="text-sm text-muted-foreground">
		{t("settings.app.portableBackup.help")}
	</p>
	<fieldset disabled={!ready} class="mt-3 grid gap-2">
		<label class="flex items-start gap-2 text-sm"
			><input
				type="checkbox"
				bind:checked={personal}
				onchange={() => (exported = "")}
			/>{t("settings.app.portableBackup.personal")}</label
		>
		<Button onclick={exportData}
			>{t("settings.app.portableBackup.export")}</Button
		>
		{#if exported}
			<label for={id + "-export"}
				>{t("settings.app.portableBackup.copy")}</label
			>
			<textarea
				id={id + "-export"}
				readonly
				rows={5}
				value={exported}
				class="w-full rounded-md border border-border bg-background p-2"
			></textarea>
			{#if typeof navigator !== "undefined" && typeof navigator.share === "function"}<Button
					variant="outline"
					onclick={() => void share()}
					>{t("settings.app.portableBackup.share")}</Button
				>{/if}
		{/if}
		<label for={id + "-file"}>{t("settings.app.portableBackup.file")}</label
		>
		<input
			id={id + "-file"}
			type="file"
			accept="application/json,.json"
			onchange={importFile}
		/>
		<label for={id + "-import"}
			>{t("settings.app.portableBackup.input")}</label
		>
		<textarea
			id={id + "-import"}
			rows={5}
			maxlength={BACKUP_LIMIT}
			bind:value={input}
			oninput={() => (preview = null)}
			class="w-full rounded-md border border-border bg-background p-2"
		></textarea>
		<Button disabled={!input.trim()} onclick={review}
			>{t("settings.app.portableBackup.preview")}</Button
		>
		{#if preview}
			<p role="status">{t("settings.app.portableBackup.review")}</p>
			<ul class="list-disc pl-4 text-sm">
				<li>{t("settings.app.portableBackup.display")}</li>
				{#if preview.value.phrases !== undefined}<li>
						{t("settings.app.portableBackup.phrases", {
							count: preview.value.phrases.length,
						})}
					</li>{/if}
				{#if preview.value.rules !== undefined}<li>
						{t("settings.app.replyRules.title")}: {preview.value
							.rules.length}
					</li>{/if}
				{#if preview.value.savedPlaces !== undefined}<li>
						{t("settings.app.portableBackup.places", {
							count: preview.value.savedPlaces.length,
						})}
					</li>{/if}
				{#if preview.value.grid || preview.value.rightNow}<li>
						{t("settings.app.portableBackup.filters")}
					</li>{/if}
			</ul>
			<Button onclick={() => void restore()}
				>{t("settings.app.portableBackup.restore")}</Button
			>
			<Button variant="outline" onclick={() => (preview = null)}
				>{t("common.actions.cancel")}</Button
			>
		{/if}
	</fieldset>
	<p
		role={error ? "alert" : "status"}
		class={["text-sm", { "text-destructive": error }]}
	>
		{message}
	</p>
</details>
