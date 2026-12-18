<script lang="ts">
	import { matureContentCovered } from "#lib/components/mature-content/mature-content.ts";
	import MatureContentCover from "#lib/components/mature-content/MatureContentCover.svelte";
	import MediaImage from "#lib/components/shared/MediaImage.svelte";
	import * as Dialog from "#lib/components/ui/dialog/index.js";
	import { t } from "#lib/i18n/index.ts";
	import { proxyMediaUrl } from "#lib/util/media.ts";
	import { preloadFullImage } from "#lib/util/photoswipe/full-size.ts";
	import { attachGalleryLightbox } from "#lib/util/photoswipe/gallery-lightbox.ts";
	import { cn } from "#lib/util/utils.ts";
	import type { RightNowPostMediaItem } from "#lib/model/right-now/feed.ts";

	let { media, own }: { media: RightNowPostMediaItem; own: boolean } =
		$props();

	const frameClass = cn(
		"relative block aspect-video w-full max-w-3xs overflow-hidden rounded-lg bg-muted",
	);

	const src = $derived(proxyMediaUrl(media.data.thumbnailUrl));
	const fullSrc = $derived(proxyMediaUrl(media.data.fullImageUrl));
	const blurred = $derived(
		!own && media.data.isNsfw && media.data.shouldBlur,
	);
	const covered = $derived(!own && matureContentCovered());
	const revealKey = $derived(JSON.stringify([media.data.mediaId, fullSrc]));

	const attachLightbox = (gallery: HTMLElement) =>
		attachGalleryLightbox({ gallery, croppedThumbs: true });
</script>

{#snippet photo()}
	<MediaImage
		{src}
		alt={t("browse.rightNow.photo.alt")}
		class="size-full rounded-xl"
		imgClass={{ "scale-110 blur-xl": blurred }}
		aspectRatio="16 / 9"
		tone="photo"
		size="md"
		loading="lazy"
		skeleton
		onload={blurred ? undefined : () => void preloadFullImage(fullSrc)}
	/>
{/snippet}

{#if covered}
	<div data-slot="right-now-post-photo" class={frameClass}>
		{@render photo()}
		<MatureContentCover class="rounded-xl" />
	</div>
{:else if blurred}
	{#key revealKey}
		<Dialog.Root>
			<div data-slot="right-now-post-photo" class={frameClass}>
				{@render photo()}
				<div
					data-slot="right-now-post-photo-caption"
					class="absolute inset-x-2 bottom-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl bg-background/90 px-3 py-2 text-center text-xs text-foreground"
				>
					<span>{t("browse.rightNow.photo.mayContainNudity")}</span>
					<Dialog.Trigger
						class="min-h-9 rounded-full bg-secondary px-3 font-semibold text-secondary-foreground focus-ring"
					>
						{t("browse.rightNow.photo.a11y.open")}
					</Dialog.Trigger>
				</div>
			</div>
			<Dialog.Content
				showCloseButton
				class="w-full gap-3 p-4 sm:max-w-2xl"
			>
				<Dialog.Title class="pr-12">
					{t("browse.rightNow.photo.alt")}
				</Dialog.Title>
				<Dialog.Description class="sr-only">
					{t("browse.rightNow.photo.mayContainNudity")}
				</Dialog.Description>
				<MediaImage
					src={fullSrc}
					alt={t("browse.rightNow.photo.alt")}
					class="max-h-[calc(var(--screen-safe)-9rem)] w-full rounded-xl"
					fit="contain"
					tone="photo"
					size="xl"
				/>
			</Dialog.Content>
		</Dialog.Root>
	{/key}
{:else}
	<div
		data-slot="right-now-post-photo"
		class="w-full max-w-3xs"
		tabindex="-1"
		{@attach attachLightbox}
	>
		<a
			href={fullSrc}
			rel="noreferrer"
			aria-label={t("browse.rightNow.photo.a11y.open")}
			class={[frameClass, "item"]}
		>
			{@render photo()}
		</a>
	</div>
{/if}
