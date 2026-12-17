<script lang="ts">
	import CameraIcon from "phosphor-svelte/lib/CameraIcon";
	import { onDestroy } from "svelte";
	import { toast } from "svelte-sonner";

	import { t } from "#lib/i18n/index.ts";
	import {
		canOpenAppSettings,
		openAppSettings,
	} from "#lib/platform/app-settings.ts";
	import {
		type CameraPermission,
		watchCameraPermission,
	} from "#lib/platform/camera-permission.ts";
	import { discardStagedMedia } from "#lib/platform/media-file.ts";
	import { stageFile } from "#lib/platform/media-intake.svelte.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { getMessageComposerContext } from "../../message-composer-context.svelte";
	import { getSendMediaOffer } from "../../send-media/send-media-offer.svelte";

	let {
		onClose,
		concise = false,
	}: { onClose: () => void; concise?: boolean } = $props();
	const composer = getMessageComposerContext();
	const offer = getSendMediaOffer();
	const iOS = currentPlatform() === "ios";
	let input: HTMLInputElement | undefined = $state();
	let staging = $state(false);
	let destroyed = false;

	onDestroy(() => {
		destroyed = true;
	});

	let cameraPermission = $state<CameraPermission>("unknown");
	$effect(() => {
		if (!iOS) return;
		return watchCameraPermission((state) => (cameraPermission = state));
	});

	function openCamera() {
		if (cameraPermission === "denied") {
			toast.error(
				t("chat.composer.attachments.media.errors.cameraBlocked"),
				{
					action: canOpenAppSettings()
						? {
								label: t(
									"chat.composer.attachments.media.errors.openSettings",
								),
								onClick: openAppSettings,
							}
						: undefined,
				},
			);
			return;
		}
		input?.click();
	}

	async function takePhoto(
		event: Event & { currentTarget: HTMLInputElement },
	) {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = "";
		if (!file || staging || composer().disabled || composer().recording)
			return;
		if (!file.type.startsWith("image/")) return;
		const conversationId = composer().conversationId;
		staging = true;
		try {
			const photo = await stageFile(file);
			const current = composer();
			if (
				destroyed ||
				current.conversationId !== conversationId ||
				current.disabled ||
				current.recording
			) {
				await discardStagedMedia([photo]);
				return;
			}
			onClose();
			await offer.offer({ conversationId, media: [photo] });
		} catch {
			toast.error(
				t("chat.composer.attachments.media.errors.openPickerFailed"),
			);
		} finally {
			staging = false;
		}
	}
</script>

{#if iOS}
	<input
		bind:this={input}
		type="file"
		accept="image/*"
		capture="environment"
		hidden
		onchange={takePhoto}
	/>
	<button
		type="button"
		class="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-secondary px-2 text-sm font-medium focus-visible:ring-2"
		disabled={staging || composer().disabled || composer().recording}
		onclick={openCamera}
	>
		<CameraIcon aria-hidden="true" class="size-5 shrink-0" />
		{t(
			concise
				? "chat.composer.attachments.media.cameraShort"
				: "chat.composer.attachments.media.takePhoto",
		)}
	</button>
{/if}
