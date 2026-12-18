<script lang="ts">
	import { onDestroy, onMount } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
	} from "#lib/api/account-caches.ts";
	import { preferencesSnapshot } from "#lib/app-data/preferences.svelte.ts";
	import { t } from "#lib/i18n/index.ts";
	import { exportDisplayBackup } from "#lib/theme/display-backup.ts";

	let { disabled }: { disabled: boolean } = $props();
	let available = $state(false);
	let busy = $state(false);
	let failed = $state(false);
	let mounted = true;

	function displayFile(content: string): File {
		return new File([content], "nightgilt-display-settings.json", {
			type: "application/json",
		});
	}

	onMount(() => {
		try {
			available =
				typeof File !== "undefined" &&
				typeof navigator.share === "function" &&
				navigator.canShare?.({ files: [displayFile("{}")] }) === true;
		} catch {
			available = false;
		}
	});
	onDestroy(() => {
		mounted = false;
	});

	async function share() {
		if (!available || disabled || busy) return;
		const owner = accountEpoch();
		busy = true;
		failed = false;
		try {
			const data = {
				files: [
					displayFile(exportDisplayBackup(preferencesSnapshot())),
				],
			};
			if (!navigator.canShare?.(data))
				throw new Error("File sharing unavailable");
			await navigator.share(data);
		} catch (error) {
			const cancelled =
				typeof error === "object" &&
				error !== null &&
				"name" in error &&
				error.name === "AbortError";
			if (mounted && isAccountEpochCurrent(owner) && !cancelled)
				failed = true;
		} finally {
			busy = false;
		}
	}
</script>

{#if available}
	<button
		class="min-h-11 rounded-lg border border-border px-3 text-sm font-semibold disabled:opacity-50"
		type="button"
		disabled={disabled || busy}
		onclick={() => void share()}
	>
		{t("settings.app.displayBackup.shareFile")}
	</button>
	{#if failed}
		<p class="text-sm text-destructive" role="alert">
			{t("settings.app.displayBackup.shareFailed")}
		</p>
	{/if}
{/if}
