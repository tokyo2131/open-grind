import {
	accountEpoch,
	isAccountEpochCurrent,
} from "#lib/api/account-caches.ts";
import { appLifecycle } from "#lib/api/app-lifecycle.svelte.ts";
import { sendMessage } from "#lib/api/messaging/messages.ts";
import type { ConversationsState } from "#lib/chat/conversations-state.svelte.ts";
import type { Drafts } from "#lib/chat/drafts.svelte.ts";
import type {
	ApiResponseMessage,
	MessageDraft,
} from "#lib/model/messaging/messages.ts";
import type { OptimisticMessage } from "./merge-messages";

export type MessageDelivery = {
	tempId: string;
	draft: MessageDraft;
	replyToMessageId?: string;
	ref: string;
};

export function pendingMessage({
	draft,
	conversationId,
	senderId,
	replyToMessage,
}: {
	draft: MessageDraft;
	conversationId: string;
	senderId: number;
	replyToMessage: ApiResponseMessage | null;
}): OptimisticMessage {
	return {
		...draft.optimistic,
		messageId: `pending-${crypto.randomUUID()}`,
		conversationId,
		senderId,
		timestamp: Date.now(),
		unsent: false,
		reactions: [],
		dynamic: false,
		replyToMessage,
		status: "pending" as const,
	};
}

type BatchScope = {
	readonly conversationId: string;
	readonly ourProfileId: number;
	readonly destroyed: boolean;
	readonly messages: readonly OptimisticMessage[];
};

function prepareAttachmentReply(
	drafts: MessageDraft[],
	store: Drafts,
	state: BatchScope,
	reply: ApiResponseMessage | null,
): MessageDraft[] {
	if (!reply || drafts.length === 0) return drafts;
	const { conversationId } = state;
	const epoch = accountEpoch();
	if (drafts.some(({ outbound }) => typeof outbound !== "function")) {
		store.clearReplyTo(conversationId);
		return drafts;
	}
	const finish = store.reserveAttachmentReply(
		conversationId,
		reply.messageId,
	);
	let remaining = drafts.length;
	return drafts.map((draft) => {
		const prepare = draft.outbound;
		if (typeof prepare !== "function") return draft;
		return {
			...draft,
			async outbound() {
				let message;
				try {
					message = await prepare();
				} catch (error) {
					// Restore only if the whole batch failed before a message
					// was available to send. An ambiguous send cannot re-arm it.
					if (--remaining === 0)
						finish(
							!state.destroyed &&
								isAccountEpochCurrent(epoch) &&
								state.messages.some(
									(row) =>
										row.messageId === reply.messageId &&
										!row.unsent,
								),
						);
					throw error;
				}
				finish(false);
				return message;
			},
		};
	});
}

export function queueMessageBatch({
	drafts,
	store,
	state,
	reply,
	enqueue,
}: {
	drafts: MessageDraft[];
	store: Drafts;
	state: BatchScope;
	reply: ApiResponseMessage | null;
	enqueue: (message: OptimisticMessage, delivery: MessageDelivery) => void;
}): void {
	for (const draft of prepareAttachmentReply(drafts, store, state, reply)) {
		const message = pendingMessage({
			draft,
			conversationId: state.conversationId,
			senderId: state.ourProfileId,
			replyToMessage: reply,
		});
		enqueue(message, {
			tempId: message.messageId,
			draft,
			replyToMessageId: reply?.messageId,
			ref: crypto.randomUUID(),
		});
	}
}

export function sendBeforeSuspending(
	{ draft: { outbound }, replyToMessageId, ref }: MessageDelivery,
	row: OptimisticMessage,
	toUserId: number,
	epoch: number,
) {
	row.status = "pending";
	row.sendError = undefined;
	row.sendFailurePhase = undefined;
	const sending = (async () => {
		if (!isAccountEpochCurrent(epoch)) return null;
		let phase: OptimisticMessage["sendFailurePhase"] = "preparation";
		try {
			const message =
				typeof outbound === "function" ? await outbound() : outbound;
			// Leaving the chat within an account preserves an explicit send.
			// A replacement account must not submit that pending attachment.
			if (!isAccountEpochCurrent(epoch)) return null;
			phase = "submission";
			return await sendMessage({
				toUserId,
				message,
				replyToMessageId,
				ref,
			});
		} catch (error) {
			if (isAccountEpochCurrent(epoch)) row.sendFailurePhase = phase;
			throw error;
		}
	})();
	appLifecycle.finishBeforeSuspending(sending);
	return sending;
}

export function markFailedMessage(
	message: OptimisticMessage | undefined,
	sending: OptimisticMessage,
	error: unknown,
): void {
	if (!message) return;
	message.status = "error";
	message.sendError = error;
	message.sendFailurePhase = sending.sendFailurePhase;
}

export function inboxPreviews({
	conversations,
	message: { conversationId, timestamp },
}: {
	conversations: ConversationsState;
	message: OptimisticMessage;
}): boolean {
	return conversations.entries.some(
		({ data }) =>
			data.conversationId === conversationId &&
			data.lastActivityTimestamp === timestamp,
	);
}

export class Deliveries {
	readonly #byTempId = new Map<string, MessageDelivery>();

	track(delivery: MessageDelivery): MessageDelivery {
		this.#byTempId.set(delivery.tempId, delivery);
		return delivery;
	}

	retryable(tempId: string): MessageDelivery | undefined {
		const delivery = this.#byTempId.get(tempId);
		return delivery?.draft.retryable?.() === false ? undefined : delivery;
	}

	delivered(tempId: string): void {
		this.#byTempId.delete(tempId);
	}

	discard(tempId: string): void {
		const delivery = this.#byTempId.get(tempId);
		this.#byTempId.delete(tempId);
		delivery?.draft.onDiscarded?.();
	}

	discardFailed(messages: readonly OptimisticMessage[]): void {
		for (const message of messages) {
			if (message.status === "error") this.discard(message.messageId);
		}
	}
}
