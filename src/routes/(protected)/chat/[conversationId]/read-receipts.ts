import {
	accountEpoch,
	isAccountEpochCurrent,
} from "#lib/api/account-caches.ts";
import { showErrorToast } from "#lib/api/error-toast.ts";
import { markConversationAsRead } from "#lib/api/messaging/conversations.ts";
import { preferencesSnapshot } from "#lib/app-data/preferences.svelte.ts";
import { readReceiptPolicyRevision } from "#lib/chat/read-receipt-policy.ts";
import { t } from "#lib/i18n/index.ts";
import { quietHoursActive } from "#lib/presence/quiet-hours.ts";
import { now } from "#lib/util/clock.ts";

const READ_DEBOUNCE_MS = 500;
const READ_MAX_WAIT_MS = 2000;

export class ReadReceiptQueue {
	readonly #account = accountEpoch();
	#entries: { messageId: string; timestamp: number; revision: number }[] = [];
	#timer: ReturnType<typeof setTimeout> | null = null;
	#deadline: number | null = null;
	#markRead: (messageId: string, current: () => boolean) => Promise<void>;
	#quiet: () => boolean;

	constructor({
		markRead,
		quiet = () => false,
	}: {
		markRead: (messageId: string, current: () => boolean) => Promise<void>;
		quiet?: () => boolean;
	}) {
		this.#markRead = markRead;
		this.#quiet = quiet;
	}

	push({
		messageId,
		timestamp,
	}: {
		messageId: string;
		timestamp: number;
	}): void {
		if (!isAccountEpochCurrent(this.#account) || this.#quiet()) return;
		this.#entries.push({
			messageId,
			timestamp,
			revision: readReceiptPolicyRevision(),
		});
		const current = now();
		this.#deadline ??= current + READ_MAX_WAIT_MS;
		if (this.#timer !== null) clearTimeout(this.#timer);
		const delay = Math.max(
			0,
			Math.min(READ_DEBOUNCE_MS, this.#deadline - current),
		);
		this.#timer = setTimeout(() => {
			void this.flush();
		}, delay);
	}

	async flush(): Promise<void> {
		const revision = readReceiptPolicyRevision();
		const current = () =>
			isAccountEpochCurrent(this.#account) &&
			revision === readReceiptPolicyRevision() &&
			!this.#quiet();
		const entries = this.#entries.filter(
			(item) => item.revision === revision,
		);
		this.#entries = [];
		this.#timer = null;
		this.#deadline = null;
		entries.sort((a, b) => a.timestamp - b.timestamp);
		const highest = entries.at(-1);
		if (!highest || !current()) return;
		await this.#markRead(highest.messageId, current);
	}

	destroy(): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
		if (this.#entries.length > 0) void this.flush();
	}
}

export function createReadReceiptQueue(
	conversationId: () => string,
): ReadReceiptQueue {
	return new ReadReceiptQueue({
		quiet: () => quietHoursActive(preferencesSnapshot().quietHours),
		markRead: async (messageId, current) => {
			if (!preferencesSnapshot().revealMessageRead) return;
			try {
				await markConversationAsRead({
					conversationId: conversationId(),
					messageId,
				});
			} catch (error) {
				if (!current()) return;
				console.error(error);
				showErrorToast({
					label: t("chat.conversations.errors.markReadFailed"),
					error,
				});
			}
		},
	});
}
