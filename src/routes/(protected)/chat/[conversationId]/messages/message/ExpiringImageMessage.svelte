<script lang="ts">
	import ImagesIcon from "phosphor-svelte/lib/ImagesIcon";
	import { onMount, untrack } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import { appLifecycle } from "#lib/api/app-lifecycle.svelte.ts";
	import { showErrorToast } from "#lib/api/error-toast.ts";
	import { getSingleMessage } from "#lib/api/messaging/messages.ts";
	import {
		MATURE_CONTENT_SETTING_HREF,
		matureContentCovered,
	} from "#lib/components/mature-content/mature-content.ts";
	import MatureContentBadge from "#lib/components/mature-content/MatureContentBadge.svelte";
	import { t } from "#lib/i18n/index.ts";
	import {
		type ExpiringImageMessage,
		expiringImageMessageSchema,
	} from "#lib/model/messaging/messages.ts";
	import { appLockLocked } from "#lib/platform/app-lock.svelte.ts";
	import {
		measureImage,
		type MediaDimensions,
	} from "#lib/util/media-dimensions.ts";
	import { proxyMediaUrl } from "#lib/util/media.ts";
	import { openLightbox } from "#lib/util/photoswipe/index.ts";
	import LockedMedia from "./LockedMedia.svelte";
	import { MessageMediaState } from "./message-media.svelte";

	let {
		conversationId,
		messageId,
		message,
		isOut,
	}: {
		conversationId: string;
		messageId: string;
		message: ExpiringImageMessage["body"];
		isOut: boolean;
	} = $props();

	const media = new MessageMediaState();
	const covered = $derived(!isOut && matureContentCovered());

	const className: import("svelte/elements").ClassValue = $derived([
		"relative",
		{ "size-full": media.clone },
	]);

	const contentClass: import("svelte/elements").ClassValue = $derived([
		"rounded-xl",
		media.cornerClass,
	]);

	const bubbleClass: import("svelte/elements").ClassValue = $derived([
		"flex w-fit items-center gap-2 px-4 py-3 text-start font-medium",
		className,
		contentClass,
		"border border-border bg-input",
	]);

	type LoadedImage = { url: string; size: MediaDimensions | null };

	type ImageState =
		| { status: "idle" }
		| { status: "loading" }
		| { status: "open"; image: LoadedImage }
		| { status: "expired" };

	let imageState = $state<ImageState>({ status: "idle" });
	const owner = accountEpoch();
	const identity = $derived(
		JSON.stringify([conversationId, messageId, message.mediaId, isOut]),
	);
	type Opening = { identity: string };
	let opening = $state.raw<Opening | null>(null);
	let cachedImage: { identity: string; image: LoadedImage } | null = null;

	function permitted() {
		return (
			!covered &&
			appLifecycle.active &&
			!appLockLocked() &&
			!document.hidden &&
			isAccountEpochCurrent(owner)
		);
	}

	function current(request: Opening) {
		return (
			opening === request && request.identity === identity && permitted()
		);
	}

	function discard() {
		opening = null;
		cachedImage = null;
		imageState = { status: "idle" };
	}

	onMount(() => {
		const unregister = registerAccountCache({ reset: discard });
		const hide = () => {
			if (document.hidden) discard();
		};
		document.addEventListener("visibilitychange", hide);
		window.addEventListener("pagehide", discard);
		return () => {
			unregister();
			document.removeEventListener("visibilitychange", hide);
			window.removeEventListener("pagehide", discard);
			discard();
		};
	});

	$effect.pre(() => {
		if (!permitted() || (opening && opening.identity !== identity))
			untrack(discard);
	});

	const ownUrl = $derived(
		isOut && message.url !== null ? proxyMediaUrl(message.url) : null,
	);

	const viewable = $derived.by(() => {
		if (isOut) {
			return ownUrl !== null;
		} else {
			return (
				imageState.status !== "expired" &&
				message.viewed !== true &&
				message.viewsRemaining !== 0
			);
		}
	});

	function openImage(event: MouseEvent & { currentTarget: HTMLElement }) {
		if (imageState.status !== "idle" || !viewable || !permitted()) return;
		if (event.detail > 0) event.currentTarget.blur();
		const request = { identity };
		opening = request;
		imageState =
			cachedImage?.identity === request.identity
				? { status: "open", image: cachedImage.image }
				: { status: "loading" };
	}

	async function fetchImageUrl(): Promise<string | null> {
		const { body: image } = await getSingleMessage({
			conversationId,
			messageId,
		}).then((res) => expiringImageMessageSchema.parse(res.message));
		return image.url === null ? null : proxyMediaUrl(image.url);
	}

	$effect(() => {
		const request = opening;
		if (imageState.status !== "loading" || !request || !current(request))
			return;
		const abort = new AbortController();
		const live = () => !abort.signal.aborted && current(request);
		untrack(() => {
			void (async () => {
				try {
					const url = ownUrl ?? (await fetchImageUrl());
					if (!live()) return;
					if (url === null) {
						opening = null;
						imageState = { status: "expired" };
						return;
					}
					const size = await measureImage(url, {
						signal: abort.signal,
					}).catch(() => null);
					if (!live()) return;
					const image = { url, size };
					cachedImage = { identity: request.identity, image };
					imageState = { status: "open", image };
				} catch (error) {
					if (!live()) return;
					opening = null;
					imageState = { status: "idle" };
					showErrorToast({
						label: t(
							"chat.message.expiringImage.errors.loadFailed",
						),
						error,
					});
				}
			})();
		});
		return () => abort.abort();
	});

	$effect(() => {
		const request = opening;
		if (imageState.status !== "open" || !request || !current(request))
			return;
		const { image } = imageState;
		const controller = new AbortController();
		const live = () => !controller.signal.aborted && current(request);
		const close = () => {
			if (!live()) return;
			opening = null;
			imageState = { status: "idle" };
		};
		openLightbox({
			items: [
				{
					src: image.url,
					width: image.size?.width ?? 0,
					height: image.size?.height ?? 0,
				},
			],
			signal: controller.signal,
			onClosed: close,
		}).catch((error: unknown) => {
			if (!live()) return;
			showErrorToast({
				label: t("chat.message.expiringImage.errors.openFailed"),
				error,
			});
			close();
		});
		return () => controller.abort();
	});
</script>

{#snippet bubbleContent()}
	<ImagesIcon size={24} weight="fill" class="shrink-0" />
	<span>{t("chat.messagePreview.expiringPhoto")}</span>
	{#if covered}
		<MatureContentBadge />
	{/if}
	{@render media.adornments?.()}
{/snippet}

{#if viewable && covered}
	<a
		data-slot="expiring-image-message-covered"
		href={MATURE_CONTENT_SETTING_HREF}
		class={bubbleClass}
		{@attach media.attach}
	>
		{@render bubbleContent()}
	</a>
{:else if viewable}
	<button
		data-slot="expiring-image-message"
		class={[
			bubbleClass,
			{
				"cursor-pointer": imageState.status === "idle",
				"opacity-50": imageState.status === "loading",
			},
		]}
		onclick={openImage}
		ondblclick={(event) => event.preventDefault()}
		aria-disabled={imageState.status !== "idle"}
		{@attach media.attach}
	>
		{@render bubbleContent()}
	</button>
{:else if isOut}
	<div
		data-slot="expiring-image-message-spent"
		class={[bubbleClass, "text-muted-foreground"]}
		{@attach media.attach}
	>
		{@render bubbleContent()}
	</div>
{:else}
	<div
		data-slot="expiring-image-message-expired"
		class={["w-fit", className, contentClass]}
		{@attach media.attach}
	>
		<LockedMedia
			class={[
				media.cornerClass,
				"gap-2 px-4 py-3 font-medium text-neutral-600 contrast-more:text-muted-foreground",
			]}
			size="sm"
		>
			{t("chat.message.expiringImage.expired")}
		</LockedMedia>
		{@render media.adornments?.()}
	</div>
{/if}

<style>
	:global(.pswp__img) {
		object-fit: contain;
	}
</style>
