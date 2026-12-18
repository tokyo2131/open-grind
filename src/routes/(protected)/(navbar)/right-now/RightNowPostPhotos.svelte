<script lang="ts">
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import type { RightNowPostMediaItem } from "#lib/model/right-now/feed.ts";
	import RightNowPostPhoto from "./RightNowPostPhoto.svelte";

	let { media, own }: { media: RightNowPostMediaItem[]; own: boolean } =
		$props();
	let index = $state(0);
	const current = $derived(Math.min(index, Math.max(0, media.length - 1)));
	const selected = $derived(media[current]);
</script>

{#if selected}
	<div class="flex w-full max-w-3xs flex-col gap-1">
		{#key selected.data.fullImageUrl}
			<RightNowPostPhoto media={selected} {own} />
		{/key}
		{#if media.length > 1}
			<div class="flex items-center justify-between gap-2">
				<Button
					variant="ghost"
					size="sm"
					disabled={current === 0}
					onclick={() => (index = current - 1)}
					>{t("browse.rightNow.photo.previous")}</Button
				>
				<span role="status" class="text-xs text-muted-foreground">
					{t("browse.rightNow.photo.position", {
						current: String(current + 1),
						total: String(media.length),
					})}
				</span>
				<Button
					variant="ghost"
					size="sm"
					disabled={current === media.length - 1}
					onclick={() => (index = current + 1)}
					>{t("browse.rightNow.photo.next")}</Button
				>
			</div>
		{/if}
	</div>
{/if}
