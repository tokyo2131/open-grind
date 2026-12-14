<script lang="ts">
	import CameraIcon from "phosphor-svelte/lib/CameraIcon";
	import { onDestroy } from "svelte";
	import { toast } from "svelte-sonner";

	import { t } from "#lib/i18n/index.ts";
	import { discardStagedMedia } from "#lib/platform/media-file.ts";
	import { stageFile } from "#lib/platform/media-intake.svelte.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { getMessageComposerContext } from "../../message-composer-context.svelte";
	import { getSendMediaOffer } from "../../send-media/send-media-offer.svelte";

	let { onClose }: { onClose: () => void } = $props();
	const composer = getMessageComposerContext();
	const offer = getSendMediaOffer();
	const iOS = currentPlatform() === "ios";
	let input: HTMLInputElement | undefined = $state();
	let staging = $state(false);
	let destroyed = false;

	onDestroy(() => {
		destroyed = true;
	});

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
		class="mx-3 mt-2 mb-1 flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium focus-visible:ring-2"
		disabled={staging || composer().disabled || composer().recording}
		onclick={() => input?.click()}
	>
		<CameraIcon class="size-5" />
		{t("chat.composer.attachments.media.takePhoto")}
	</button>
{/if}
