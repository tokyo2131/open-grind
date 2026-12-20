<script lang="ts">
	import { t } from "#lib/i18n/index.ts";

	let {
		search = $bindable(""),
		showScope = false,
		partial = false,
		count = 0,
	}: {
		search?: string;
		showScope?: boolean;
		partial?: boolean;
		count?: number;
	} = $props();
</script>

<input
	type="search"
	bind:value={search}
	aria-label={t("chat.conversations.searchLoaded")}
	aria-describedby={showScope
		? "inbox-search-fields inbox-search-scope"
		: "inbox-search-fields"}
	placeholder={t("chat.conversations.searchLoaded")}
	class="mt-2 min-h-11 w-full rounded-lg border border-border bg-secondary px-3 text-base outline-none focus-visible:ring-2"
/>
<p id="inbox-search-fields" class="mt-1 text-xs text-muted-foreground">
	{t("chat.conversations.searchFields")}
</p>
{#if showScope}
	<p id="inbox-search-scope" class="mt-1 text-xs text-muted-foreground">
		{t(
			partial
				? "chat.conversations.searchPartial"
				: "chat.conversations.searchComplete",
			{ count },
		)}
	</p>
{/if}
