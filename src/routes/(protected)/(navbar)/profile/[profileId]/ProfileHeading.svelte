<script lang="ts">
	import { t } from "#lib/i18n/index.ts";

	let {
		displayName,
		age,
		featured = false,
	}: {
		displayName: string | null;
		age: number | null | undefined;
		featured?: boolean;
	} = $props();
</script>

<h1
	class={[
		"wrap-break-word",
		{
			"text-3xl font-bold tracking-tight": featured,
			"text-2xl": !featured,
		},
	]}
>
	{#if displayName !== null}
		<span class="font-semibold" translate="no">
			{displayName}
		</span>{:else}<span
			class="font-normal tracking-tight text-muted-foreground italic"
		>
			{t("common.someone")}
		</span>{/if}{#if age === undefined}, <span
			data-slot="skeleton"
			class="inline-block h-5 w-[2ch] rounded-2xl bg-muted align-middle motion-safe:animate-pulse"
		></span>{:else if age !== null}, {age}
	{/if}
</h1>
