import {
	accountEpoch,
	isAccountEpochCurrent,
} from "#lib/api/account-caches.ts";
import { showErrorToast } from "#lib/api/error-toast.ts";
import { markConversationAsRead } from "#lib/api/messaging/conversations.ts";
import { readReceiptPolicyRevision } from "#lib/chat/read-receipt-policy.ts";
import { t } from "#lib/i18n/index.ts";
import type { Conversation } from "#lib/model/messaging/conversations.ts";

type Restore = () => void;
type PendingRead = { restore: Restore; revision: number };

export class ConversationReadRequests {
	readonly #account = accountEpoch();
	readonly #waiting = new Map<string, PendingRead[]>();
	readonly #sending = new Set<string>();
	readonly #snapshots = new Map<string, number>();
	readonly #unlistedUnread = new Set<string>();

	noteSnapshot(conversationId: string): void {
		this.#snapshots.set(
			conversationId,
			(this.#snapshots.get(conversationId) ?? 0) + 1,
		);
	}

	read(entry: Conversation): Promise<void> {
		const { conversationId } = entry.data;
		const cleared = entry.data.unreadCount;
		if (cleared === 0) return Promise.resolve();
		entry.data.unreadCount = 0;
		const snapshot = this.#snapshots.get(conversationId);
		return this.#queue(conversationId, () => {
			if (this.#snapshots.get(conversationId) === snapshot)
				entry.data.unreadCount += cleared;
		});
	}

	noteUnlistedUnread(conversationId: string): void {
		this.#unlistedUnread.add(conversationId);
	}

	readUnlisted(conversationId: string): Promise<void> {
		if (!this.#unlistedUnread.delete(conversationId))
			return Promise.resolve();
		return this.#queue(conversationId, () =>
			this.#unlistedUnread.add(conversationId),
		);
	}

	#queue(conversationId: string, restore: Restore): Promise<void> {
		if (!isAccountEpochCurrent(this.#account)) return Promise.resolve();
		const waiting = this.#waiting.get(conversationId) ?? [];
		waiting.push({ restore, revision: readReceiptPolicyRevision() });
		this.#waiting.set(conversationId, waiting);
		if (this.#sending.has(conversationId)) return Promise.resolve();
		return this.#send(conversationId);
	}

	async #send(conversationId: string): Promise<void> {
		this.#sending.add(conversationId);
		try {
			for (
				let batch = this.#take(conversationId);
				batch.length > 0;
				batch = this.#take(conversationId)
			) {
				const revision = readReceiptPolicyRevision();
				if (!isAccountEpochCurrent(this.#account)) break;
				if (!batch.some((read) => read.revision === revision)) continue;
				try {
					await markConversationAsRead({ conversationId });
				} catch (error) {
					if (
						!isAccountEpochCurrent(this.#account) ||
						revision !== readReceiptPolicyRevision()
					)
						continue;
					console.error(error);
					showErrorToast({
						label: t("chat.conversations.errors.markReadFailed"),
						error,
					});
					for (const read of [
						...batch,
						...this.#take(conversationId),
					])
						if (read.revision === revision) read.restore();
					return;
				}
			}
		} finally {
			this.#sending.delete(conversationId);
		}
	}

	#take(conversationId: string): PendingRead[] {
		const batch = this.#waiting.get(conversationId) ?? [];
		this.#waiting.delete(conversationId);
		return batch;
	}
}
