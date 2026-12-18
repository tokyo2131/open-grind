<script lang="ts">
	import {
		blockHistoryRevision,
		readOwnBlockHistory,
	} from "#lib/api/browse/block-history.ts";
	import { formatClockTime, formatDate } from "#lib/i18n/format.ts";
	import { t } from "#lib/i18n/index.ts";

	let { ourProfileId }: { ourProfileId: number } = $props();
	const entries = $derived.by(() => {
		void $blockHistoryRevision;
		return readOwnBlockHistory(ourProfileId);
	});
</script>

<details class="mx-4 mb-3 rounded-xl border border-border px-4 py-3">
	<summary class="min-h-11 cursor-pointer font-medium">
		{t("settings.blocked.history.title")}
	</summary>
	<p class="text-sm text-muted-foreground">
		{t("settings.blocked.history.scope")}
	</p>
	{#if entries.length}
		<ol class="mt-3 divide-y divide-border">
			{#each entries as entry (entry)}
				<li class="py-2 text-sm">
					<span>
						{t(
							entry.action === "block"
								? "settings.blocked.history.block"
								: "settings.blocked.history.unblock",
							{ id: String(entry.profileId) },
						)}
					</span>
					<time
						datetime={new Date(entry.at).toISOString()}
						class="block text-muted-foreground"
					>
						{formatDate({ date: entry.at, preset: "dayMonthYear" })}
						{formatClockTime(entry.at)}
					</time>
				</li>
			{/each}
		</ol>
	{:else}
		<p class="mt-3 text-sm">{t("settings.blocked.history.empty")}</p>
	{/if}
</details>
