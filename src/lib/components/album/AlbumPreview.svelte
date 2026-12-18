<script lang="ts">
	import ImagesIcon from "phosphor-svelte/lib/ImagesIcon";
	import VideoIcon from "phosphor-svelte/lib/VideoIcon";
	import type { Snippet } from "svelte";
	import type { Attachment } from "svelte/attachments";
	import type { ClassValue } from "svelte/elements";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import { showErrorToast } from "#lib/api/error-toast.ts";
	import { matureContentCovered } from "#lib/components/mature-content/mature-content.ts";
	import MatureContentCover from "#lib/components/mature-content/MatureContentCover.svelte";
	import MediaImage from "#lib/components/shared/MediaImage.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { proxyMediaUrl } from "#lib/util/media.ts";
	import { stableSignedUrl } from "#lib/util/signed-url.ts";
	import {
		type AlbumSlide,
		loadAlbumSlides,
		openAlbumLightbox,
	} from "./album-lightbox";

	let {
		albumId,
		albumContentId,
		coverUrl,
		hasPhoto,
		hasVideo,
		ourAlbum = false,
		freshAccess = false,
		label,
		class: className,
		contentClass,
		attach = () => {},
		onexpired,
		onreply,
		onreact,
		children,
	}: {
		albumId: number;
		albumContentId?: number;
		coverUrl: string | null;
		hasPhoto: boolean;
		hasVideo: boolean;
		ourAlbum?: boolean;
		freshAccess?: boolean;
		label?: string;
		class?: ClassValue;
		contentClass?: ClassValue;
		attach?: Attachment<HTMLElement>;
		onexpired?: () => Promise<void>;
		onreact?: (slide: AlbumSlide) => void;
		onreply?: (reply: { slide: AlbumSlide; text: string }) => void;
		children?: Snippet;
	} = $props();

	type OpenTarget = {
		albumId: number;
		albumContentId: number | undefined;
		freshAccess: boolean;
	};

	let target = $state.raw<OpenTarget | null>(null);
	let loading = $state(false);
	const covered = $derived(!ourAlbum && matureContentCovered());
	const revalidateAccess = $derived(freshAccess || !ourAlbum);
	const accessibleLabel = $derived(
		label ?? t("media.album.preview.a11y.open"),
	);

	let loadedCoverUrl = $state<string | null>(null);
	const shownCoverUrl = $derived(
		stableSignedUrl({ latest: coverUrl, loaded: loadedCoverUrl }),
	);

	function matchesTarget(selected: OpenTarget): boolean {
		return (
			!covered &&
			selected.albumId === albumId &&
			selected.albumContentId === albumContentId &&
			selected.freshAccess === revalidateAccess
		);
	}

	function open(event: MouseEvent & { currentTarget: HTMLElement }) {
		if (target || covered) return;
		if (!event.currentTarget.matches(":focus-visible"))
			event.currentTarget.blur();
		loading = true;
		target = { albumId, albumContentId, freshAccess: revalidateAccess };
	}

	$effect(() => {
		const selected = target;
		if (!selected) return;
		function finish() {
			if (target !== selected) return;
			target = null;
			loading = false;
		}
		if (!matchesTarget(selected)) {
			finish();
			return;
		}

		const controller = new AbortController();
		const { signal } = controller;
		const epoch = accountEpoch();
		const current = () =>
			!signal.aborted &&
			isAccountEpochCurrent(epoch) &&
			matchesTarget(selected);

		const release = registerAccountCache({
			reset: () => {
				controller.abort();
				finish();
			},
		});

		async function show(selected: OpenTarget) {
			let opening = false;
			try {
				const slides = await loadAlbumSlides(selected.albumId, {
					fresh: selected.freshAccess,
					signal,
				});
				if (!current()) return;
				if (slides.length === 0) {
					finish();
					return;
				}
				opening = true;
				loading = false;
				await openAlbumLightbox({
					...selected,
					slides,
					signal,
					onClosed: finish,
					onreply:
						onreply &&
						((reply) => {
							if (current()) onreply?.(reply);
						}),
					onreact:
						onreact &&
						((slide) => {
							if (current()) onreact?.(slide);
						}),
				});
			} catch (error: unknown) {
				if (!current()) return;
				console.error(error);
				showErrorToast({
					label: t(
						opening
							? "media.album.preview.errors.openFailed"
							: "media.album.preview.errors.loadFailed",
					),
					error,
				});
				finish();
			}
		}
		void show(selected);
		return () => {
			release();
			controller.abort();
		};
	});
</script>

{#snippet content()}
	<MediaImage
		src={proxyMediaUrl(shownCoverUrl)}
		onload={() => (loadedCoverUrl = shownCoverUrl)}
		{onexpired}
		class="absolute top-0 left-0 h-full w-full rounded-[inherit]"
		imgClass="bg-card-foreground/10"
	/>
	<div class={["@container absolute top-0 left-0 size-full", contentClass]}>
		<div
			class="absolute bottom-1/5 left-1/2 flex -translate-x-1/2 items-center gap-1 px-2 py-0.5 *:aspect-square *:w-[24cqw] *:rounded-full *:bg-card *:p-[6cqw]"
		>
			{#if hasPhoto}
				<div data-slot="album-preview-photo-badge">
					<ImagesIcon
						width="100%"
						height="auto"
						weight="fill"
						color="var(--color-neutral-200)"
					/>
				</div>
			{/if}
			{#if hasVideo}
				<div data-slot="album-preview-video-badge">
					<VideoIcon
						width="100%"
						height="auto"
						weight="fill"
						color="var(--color-neutral-200)"
					/>
				</div>
			{/if}
		</div>
	</div>
{/snippet}

{#if covered}
	<div
		data-slot="album-preview"
		role="group"
		aria-label={accessibleLabel}
		class={["relative", className, contentClass]}
		{@attach attach}
	>
		{@render content()}
		<MatureContentCover class="rounded-[inherit]" />
		{@render children?.()}
	</div>
{:else}
	<button
		data-slot="album-preview"
		class={[
			"focus-ring-overlay relative",
			className,
			contentClass,
			{ "cursor-pointer": target === null, "opacity-50": loading },
		]}
		aria-label={accessibleLabel}
		onclick={open}
		aria-disabled={target !== null}
		{@attach attach}
	>
		{@render content()}
		{@render children?.()}
	</button>
{/if}

<style>
	:global(.pswp__img) {
		object-fit: contain;
	}
</style>
