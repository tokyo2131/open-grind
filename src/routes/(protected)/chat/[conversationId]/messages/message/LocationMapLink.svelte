<script lang="ts">
	import MapPinIcon from "phosphor-svelte/lib/MapPinIcon";

	import { t } from "#lib/i18n/index.ts";
	import { openExternalLink } from "#lib/platform/link-opener.ts";
	import type { LocationMessage } from "#lib/model/messaging/messages.ts";
	import {
		MAP_PREVIEW_HEIGHT,
		MAP_PREVIEW_WIDTH,
		previewTiles,
	} from "./map-preview";
	import { singleClick } from "./single-click";

	let {
		message,
		mapUrl,
	}: { message: LocationMessage["body"]; mapUrl: string } = $props();

	const tiles = $derived(previewTiles(message.lat, message.lon));
	let previewFailed = $state(false);

	function openMap(event: MouseEvent) {
		event.preventDefault();
		openExternalLink(mapUrl);
	}
</script>

<a
	href={mapUrl}
	onclick={openMap}
	{@attach singleClick}
	class="-mx-3 -my-2 flex flex-col rounded-[inherit] select-none"
>
	{#if !previewFailed}
		<div
			class="relative -mb-1 overflow-hidden rounded-t-[inherit] bg-muted dark:[&_img]:brightness-[0.8] dark:[&_img]:hue-rotate-180 dark:[&_img]:invert"
			style:width="{MAP_PREVIEW_WIDTH}px"
			style:height="{MAP_PREVIEW_HEIGHT}px"
			style:max-width="100%"
			data-testid="location-map-preview"
			aria-hidden="true"
		>
			{#each tiles as tile (tile.url)}
				<img
					src={tile.url}
					alt=""
					width="256"
					height="256"
					loading="lazy"
					decoding="async"
					draggable="false"
					referrerpolicy="strict-origin-when-cross-origin"
					class="pointer-events-none absolute max-w-none dark:brightness-[0.8] dark:hue-rotate-180 dark:invert"
					style:left="{tile.left}px"
					style:top="{tile.top}px"
					onerror={() => (previewFailed = true)}
				/>
			{/each}
			<MapPinIcon
				size={32}
				weight="fill"
				class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-full text-red-600 drop-shadow"
			/>
		</div>
	{/if}
	<div class="flex items-center gap-3 px-3 py-2">
		<MapPinIcon size={28} weight="fill" aria-hidden="true" />
		<div>
			<div class="font-medium">
				{t("chat.message.location.title")}
			</div>
			<div class="text-xs opacity-70">
				<span translate="no" dir="ltr"
					>{message.lat.toFixed(5)}, {message.lon.toFixed(5)}</span
				>
			</div>
			<span class="text-sm underline underline-offset-2">
				{t("chat.message.location.openMap")}
			</span>
		</div>
	</div>
</a>
