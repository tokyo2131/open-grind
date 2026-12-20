<script lang="ts">
	import {
		exportAccountBackup,
		importAccountBackup,
	} from "#lib/backup/account-backup.ts";
	import Button from "#lib/components/ui/button/button.svelte";
	import { t } from "#lib/i18n/index.ts";

	let status = $state<string | null>(null);
	let fileInput: HTMLInputElement | undefined = $state();

	async function exportBackup() {
		const bytes = await exportAccountBackup();
		const blob = new Blob([bytes.slice()], { type: "application/zip" });
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = "nightgilt-backup.zip";
		link.click();
		URL.revokeObjectURL(url);
		status = t("settings.app.backup.exported");
	}

	async function importBackup(file: File) {
		try {
			const restored = await importAccountBackup(
				new Uint8Array(await file.arrayBuffer()),
			);
			status = t("settings.app.backup.imported", { count: restored });
		} catch {
			status = t("settings.app.backup.invalid");
		}
	}
</script>

<p class="px-1 text-sm text-muted-foreground">
	{t("settings.app.backup.summary")}
</p>
<div class="flex flex-col gap-2 px-1">
	<Button type="button" onclick={() => void exportBackup()}>
		{t("settings.app.backup.export")}
	</Button>
	<input
		bind:this={fileInput}
		class="sr-only"
		type="file"
		accept=".zip,application/zip"
		onchange={(event) => {
			const file = event.currentTarget.files?.[0];
			if (file) void importBackup(file);
		}}
	/>
	<Button type="button" variant="outline" onclick={() => fileInput?.click()}>
		{t("settings.app.backup.import")}
	</Button>
	{#if status}
		<p class="text-sm">{status}</p>
	{/if}
</div>
