<script lang="ts">
	import { onMount } from "svelte";

	import Button from "#lib/components/ui/button/button.svelte";
	import { t } from "#lib/i18n/index.ts";
	import {
		clearMediaLibrary,
		mediaLibraryStatus,
		type MediaLibraryStatus,
	} from "#lib/media/library.ts";

	let status = $state<MediaLibraryStatus | null>(null);
	let error = $state<string | null>(null);

	async function refresh() {
		try {
			status = await mediaLibraryStatus();
			error = null;
		} catch {
			error = t("settings.app.mediaLibrary.loadFailed");
		}
	}

	onMount(() => {
		void refresh();
	});

	function formatBytes(bytes: number): string {
		if (bytes < 1024)
			return t("settings.app.mediaLibrary.bytes", {
				size: String(bytes),
			});
		if (bytes < 1024 * 1024)
			return t("settings.app.mediaLibrary.kilobytes", {
				size: (bytes / 1024).toFixed(1),
			});
		return t("settings.app.mediaLibrary.megabytes", {
			size: (bytes / (1024 * 1024)).toFixed(1),
		});
	}
</script>

<p class="px-1 text-sm text-muted-foreground">
	{t("settings.app.mediaLibrary.summary")}
</p>
{#if error}
	<p class="px-1 text-sm text-destructive">{error}</p>
{:else if status}
	<ul class="px-1 text-sm">
		<li>
			{t("settings.app.mediaLibrary.cached", {
				count: status.cachedItems,
			})}
			· {formatBytes(status.cachedBytes)}
		</li>
		<li>
			{t("settings.app.mediaLibrary.staged", {
				count: status.stagedItems,
			})}
			· {formatBytes(status.stagedBytes)}
		</li>
	</ul>
	<div class="flex gap-2 px-1">
		<Button type="button" variant="outline" onclick={() => void refresh()}>
			{t("settings.app.mediaLibrary.refresh")}
		</Button>
		<Button
			type="button"
			onclick={() =>
				void clearMediaLibrary()
					.then((next) => {
						status = next;
					})
					.catch(() => {
						error = t("settings.app.mediaLibrary.clearFailed");
					})}
		>
			{t("settings.app.mediaLibrary.clear")}
		</Button>
	</div>
{/if}
