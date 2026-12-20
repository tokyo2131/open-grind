import { createContext, onDestroy, untrack } from "svelte";
import { toast } from "svelte-sonner";

import { registerAccountCache } from "#lib/api/account-caches.ts";
import {
	chatMediaFailureMessage,
	uploadChatMediaFile,
} from "#lib/api/messaging/chat-media.ts";
import { uploadRefusalMessage } from "#lib/api/methods.ts";
import { t } from "#lib/i18n/index.ts";
import {
	type ImageTransform,
	transformImageDataUrl,
} from "#lib/media/image-transform.ts";
import { chatMediaMaxLabel } from "#lib/model/messaging/chat-media-limits.ts";
import {
	discardStagedMedia,
	type MediaPreview,
	previewMedia,
} from "#lib/platform/media-file.ts";
import {
	type ScreenedMedia,
	screenMedia,
	stageFile,
} from "#lib/platform/media-intake.svelte.ts";
import { Generation } from "#lib/util/generation.ts";
import { createSerialQueue } from "#lib/util/serial-queue.ts";
import type { PickedMedia } from "#lib/platform/media-picker.ts";
import { sendNowDraft } from "../attachments/media/media-messages";
import type { MessageComposerContext } from "../message-composer-context.svelte";

export type OfferedMedia = ScreenedMedia & {
	preview: MediaPreview | null;
	previewing: boolean;
};

async function upload({ media, inspection }: ScreenedMedia): Promise<number> {
	try {
		return (await uploadChatMediaFile(media, { inspection })).mediaId;
	} catch (error) {
		toast.error(chatMediaFailureMessage(error));
		throw error;
	}
}

export class SendMediaOffer {
	items = $state<OfferedMedia[]>([]);
	#activeConversationId = $state<string | null>(null);
	#composers = $state.raw<MessageComposerContext[]>([]);
	readonly #selections = new Generation();

	get sendable(): boolean {
		return this.#composer() !== undefined;
	}

	#composer(): MessageComposerContext | undefined {
		return this.#composers.findLast((composer) => {
			const { conversationId, disabled, recording } = composer();
			return (
				conversationId === this.#activeConversationId &&
				!disabled &&
				!recording
			);
		});
	}

	lend(composer: MessageComposerContext): void {
		$effect(() => {
			this.#composers = [...untrack(() => this.#composers), composer];
			return () => {
				this.#composers = this.#composers.filter(
					(lent) => lent !== composer,
				);
			};
		});
	}

	async offer({
		conversationId,
		media,
	}: {
		conversationId: string;
		media: PickedMedia[];
	}): Promise<void> {
		const scope = this.#selections.current;
		const ownsScope = () =>
			!this.#selections.isStale(scope) &&
			this.#activeConversationId === conversationId;
		const isCurrent = () => ownsScope() && this.#composer() !== undefined;
		if (!isCurrent()) {
			await discardStagedMedia(media);
			return;
		}
		const screened = await screenMedia({ media, videos: true, isCurrent });
		if (!isCurrent()) {
			await discardStagedMedia(screened.map((item) => item.media));
			return;
		}
		const start = this.items.length;
		this.items.push(
			...screened.map((item) => ({
				...item,
				preview: null,
				previewing: item.inspection.kind === "photo",
			})),
		);
		for (const item of this.items.slice(start)) {
			if (item.previewing) void this.#loadPreview(item, ownsScope);
		}
	}

	async #loadPreview(
		item: OfferedMedia,
		isCurrent: () => boolean,
	): Promise<void> {
		try {
			const preview = await previewMedia(item.media);
			if (isCurrent()) item.preview = preview;
		} catch (error) {
			if (!isCurrent()) return;
			console.error(error);
			toast.error(
				uploadRefusalMessage({
					error,
					limitLabel: chatMediaMaxLabel(),
				}) ?? t("chat.composer.sendMedia.errors.previewFailed"),
			);
			this.items = this.items.filter((offered) => offered !== item);
			void discardStagedMedia([item.media]);
		} finally {
			if (isCurrent()) item.previewing = false;
		}
	}

	send(): void {
		const composer = this.#composer();
		if (
			composer === undefined ||
			this.items.some((item) => item.previewing)
		)
			return;
		const items = this.items;
		this.#selections.next();
		this.items = [];
		const inTurn = createSerialQueue();
		void composer().sendMessages(
			items.map(({ media, inspection, preview }) =>
				sendNowDraft({
					inspection,
					preview,
					upload: () => inTurn(() => upload({ media, inspection })),
					singleUse: media.source === "staged",
				}),
			),
		);
	}

	async transform(key: string, kind: ImageTransform): Promise<void> {
		const item = this.items.find((offered) => offered.media.key === key);
		if (
			item === undefined ||
			item.preview === null ||
			item.inspection.kind !== "photo" ||
			item.previewing
		)
			return;
		item.previewing = true;
		try {
			const next = await transformImageDataUrl(
				item.preview.dataUrl,
				kind,
			);
			const file = new File([next.blob], "photo.jpg", {
				type: "image/jpeg",
			});
			const media = await stageFile(file);
			void discardStagedMedia([item.media]);
			item.media = media;
			item.inspection = {
				kind: "photo",
				size: file.size,
				width: next.width,
				height: next.height,
			};
			item.preview = {
				dataUrl: next.dataUrl,
				width: next.width,
				height: next.height,
			};
		} catch (error) {
			console.error(error);
			toast.error(t("chat.composer.sendMedia.errors.transformFailed"));
		} finally {
			item.previewing = false;
		}
	}

	cancel(): void {
		this.#selections.next();
		const items = this.items;
		this.items = [];
		if (items.length > 0)
			void discardStagedMedia(items.map(({ media }) => media));
	}

	keepFor(conversationId: string | null): void {
		untrack(() => {
			if (this.#activeConversationId === conversationId) return;
			this.#activeConversationId = conversationId;
			this.cancel();
		});
	}
}

const [getSendMediaOffer, setSendMediaOffer] = createContext<SendMediaOffer>();

export { getSendMediaOffer };

export function provideSendMediaOffer(): SendMediaOffer {
	const offer = new SendMediaOffer();
	setSendMediaOffer(offer);
	const unregister = registerAccountCache({
		reset: () => offer.keepFor(null),
	});
	onDestroy(() => {
		unregister();
		offer.keepFor(null);
	});
	return offer;
}
