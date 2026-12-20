<script lang="ts">
	import { t } from "#lib/i18n/index.ts";
	import { searchSettings } from "#lib/settings/settings-search.ts";

	let {
		...attributes
	}: Omit<
		import("svelte/elements").HTMLAttributes<HTMLInputElement>,
		"type"
	> = $props();

	let query = $state("");
	const hits = $derived(searchSettings(query));
</script>

<div class="flex flex-col gap-1">
	<input
		type="search"
		bind:value={query}
		aria-label={t("settings.me.search")}
		placeholder={t("settings.me.search")}
		class="min-h-9 w-full rounded-lg border border-border bg-secondary px-3"
		{...attributes}
	/>
	{#if hits.length > 0}
		<ul class="flex flex-col">
			{#each hits as hit (hit.href)}
				<li>
					<a class="block min-h-11 px-3 py-2 text-sm" href={hit.href}>
						{t(hit.title)}
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</div>
