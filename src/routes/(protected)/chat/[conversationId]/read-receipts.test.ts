import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { markConversationAsRead, showErrorToast } = vi.hoisted(() => ({
	markConversationAsRead: vi.fn<() => Promise<void>>(),
	showErrorToast: vi.fn(),
}));
vi.mock("#lib/api/messaging/conversations.ts", () => ({
	markConversationAsRead,
}));
vi.mock("#lib/api/error-toast.ts", () => ({ showErrorToast }));
vi.mock("#lib/app-data/preferences.svelte.ts", () => ({
	preferencesSnapshot: () => ({ quietHours: null, revealMessageRead: true }),
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import { beginReadReceiptPreferenceWrite } from "#lib/chat/read-receipt-policy.ts";
import { createReadReceiptQueue, ReadReceiptQueue } from "./read-receipts";

beforeEach(() => {
	vi.clearAllMocks();
	markConversationAsRead.mockResolvedValue(undefined);
	vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("outgoing message-specific read receipts", () => {
	it("never queues activity that happened during a scheduled pause", async () => {
		let quiet = true;
		const markRead = vi.fn().mockResolvedValue(undefined);
		const queue = new ReadReceiptQueue({ markRead, quiet: () => quiet });
		queue.push({ messageId: "during-pause", timestamp: 1000 });
		quiet = false;
		await vi.advanceTimersByTimeAsync(600);
		expect(markRead).not.toHaveBeenCalled();
		queue.push({ messageId: "after-pause", timestamp: 1100 });
		await vi.advanceTimersByTimeAsync(600);
		expect(markRead).toHaveBeenCalledExactlyOnceWith(
			"after-pause",
			expect.any(Function),
		);
	});

	it("does not flush a queued receipt after its account resets", async () => {
		const queue = createReadReceiptQueue(() => "fixture-chat");
		queue.push({ messageId: "old", timestamp: 1000 });
		clearAccountCaches();
		queue.destroy();
		await vi.advanceTimersByTimeAsync(500);
		expect(markConversationAsRead).not.toHaveBeenCalled();
	});

	it("does not replay reads from before a sharing change", async () => {
		const queue = createReadReceiptQueue(() => "fixture-chat");
		queue.push({ messageId: "old", timestamp: 2000 });
		beginReadReceiptPreferenceWrite()();
		queue.push({ messageId: "new", timestamp: 1000 });
		await vi.advanceTimersByTimeAsync(500);
		expect(markConversationAsRead).toHaveBeenCalledExactlyOnceWith({
			conversationId: "fixture-chat",
			messageId: "new",
		});
	});

	it("does not surface a receipt error from the old account", async () => {
		const response = Promise.withResolvers<void>();
		markConversationAsRead.mockReturnValueOnce(response.promise);
		const queue = createReadReceiptQueue(() => "fixture-chat");
		queue.push({ messageId: "old", timestamp: 1000 });
		await vi.advanceTimersByTimeAsync(500);
		expect(markConversationAsRead).toHaveBeenCalledOnce();

		clearAccountCaches();
		response.reject(new Error("fixture"));
		await vi.advanceTimersByTimeAsync(0);
		expect(showErrorToast).not.toHaveBeenCalled();
	});
});
