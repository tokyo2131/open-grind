<script lang="ts">
	import type { Snippet } from "svelte";

	import { Skeleton } from "#lib/components/ui/skeleton/index.ts";
	import ProfileHeading, {
		profileHeadingSize,
	} from "./ProfileHeading.svelte";

	let {
		headline = null,
		featured = false,
		status,
		statusSlot = "profile-status-row",
		actions,
		reserveActions = false,
	}: {
		headline?: {
			displayName: string | null;
			age: number | null | undefined;
		} | null;
		featured?: boolean;
		status?: Snippet;
		statusSlot?: "profile-status-row" | "profile-preview-status";
		actions?: Snippet;
		reserveActions?: boolean;
	} = $props();
</script>

{#if headline}
	<ProfileHeading {...headline} {featured} />
{:else}
	<div
		data-slot="profile-summary-heading"
		class={["flex min-h-lh items-center", profileHeadingSize(featured)]}
		aria-hidden="true"
	>
		<Skeleton class="h-6 w-40 max-w-full" />
	</div>
{/if}

<div
	data-slot={status ? statusSlot : "profile-summary-status"}
	class="mt-1 flex min-h-lh flex-wrap items-center gap-x-3 gap-y-1 text-sm"
	aria-hidden={status ? undefined : "true"}
>
	{#if status}
		{@render status()}
	{:else}
		<Skeleton class="h-3 w-24 max-w-full" />
		<Skeleton class="h-3 w-14 max-w-full" />
	{/if}
</div>

{#if actions || reserveActions}
	<div
		data-slot="profile-summary-actions"
		class="mt-4 flex items-center gap-3"
		aria-hidden={actions ? undefined : "true"}
	>
		{#if actions}
			{@render actions()}
		{:else}
			<Skeleton class="h-11 flex-1" />
			<Skeleton class="h-11 w-24 shrink-0" />
		{/if}
	</div>
{/if}
