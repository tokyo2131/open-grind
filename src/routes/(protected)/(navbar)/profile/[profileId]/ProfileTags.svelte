<script lang="ts">
	import { getTags } from "#lib/api/users/tags.ts";
	import { Badge } from "#lib/components/ui/badge/index.ts";
	import { tagLabel, tagTextByKey } from "#lib/model/users/tags.ts";

	let { tags }: { tags: string[] | null } = $props();

	let textByKey = $state.raw(new Map<string, string>());
	$effect(() => {
		let superseded = false;
		if (!tags?.length) return;
		getTags()
			.then((languages) => {
				if (!superseded) textByKey = tagTextByKey(languages);
			})
			.catch((error: unknown) =>
				console.error("Failed to load tags", error),
			);
		return () => (superseded = true);
	});
</script>

{#if tags !== null && tags.length > 0}
	<div class="mt-4 flex flex-wrap items-center gap-1">
		{#each tags as tag (tag)}
			<Badge variant="secondary" class="font-normal">
				{tagLabel(textByKey, tag)}
			</Badge>
		{/each}
	</div>
{/if}
