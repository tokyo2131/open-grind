import { describe, expect, it } from "vitest";

import { Drafts } from "#lib/chat/drafts.svelte.ts";
import { draftFromMessage } from "#lib/model/messaging/messages.ts";
import type {
	ApiResponseMessage,
	OutboundMessage,
} from "#lib/model/messaging/messages.ts";
import type { OptimisticMessage } from "./merge-messages";
import { type MessageDelivery, queueMessageBatch } from "./outgoing-messages";

const conversationId = "2:42";
const quote = { messageId: "quoted", unsent: false } as ApiResponseMessage;
const prepared = draftFromMessage({
	type: "Text",
	body: { text: "synthetic" },
});

function start(...outbounds: (() => Promise<OutboundMessage>)[]) {
	const store = new Drafts();
	const state = {
		conversationId,
		ourProfileId: 42,
		destroyed: false,
		messages: [{ ...quote, status: "sent" }] as OptimisticMessage[],
	};
	store.setReplyTo({ conversationId, messageId: quote.messageId });
	const queued: MessageDelivery[] = [];
	queueMessageBatch({
		drafts: outbounds.map((outbound) => ({ ...prepared, outbound })),
		store,
		state,
		reply: quote,
		enqueue: (_, delivery) => queued.push(delivery),
	});
	const dispatch = (index: number) => {
		const outbound = queued[index]?.draft.outbound;
		if (typeof outbound !== "function")
			throw Error("No deferred attachment");
		return outbound();
	};
	return { store, state, queued, dispatch };
}

const refused = () => Promise.reject(new Error("fixture upload refused"));
const available = () =>
	Promise.resolve<OutboundMessage>({
		type: "Text",
		body: { text: "synthetic" },
	});

describe("failed attachment reply preparation", () => {
	it("restores the original quote only when every attachment failed before sending", async () => {
		const { store, queued, dispatch } = start(refused, refused);
		expect(queued.map((item) => item.replyToMessageId)).toEqual([
			"quoted",
			"quoted",
		]);
		expect(store.replyTo(conversationId)).toBeNull();
		await expect(dispatch(0)).rejects.toThrow("fixture upload refused");
		expect(store.replyTo(conversationId)).toBeNull();
		await expect(dispatch(1)).rejects.toThrow("fixture upload refused");
		expect(store.replyTo(conversationId)).toBe("quoted");
	});

	it("keeps the quote consumed when another attachment became sendable", async () => {
		const { store, dispatch } = start(available, refused);
		await expect(dispatch(0)).resolves.toEqual(prepared.optimistic);
		await expect(dispatch(1)).rejects.toThrow("fixture upload refused");
		expect(store.replyTo(conversationId)).toBeNull();
	});

	it.each(["new quote", "cleared quote", "destroyed", "removed"] as const)(
		"does not restore an old attachment quote after %s",
		async (change) => {
			const { store, state, dispatch } = start(refused);
			switch (change) {
				case "new quote":
					store.setReplyTo({ conversationId, messageId: "new" });
					break;
				case "cleared quote":
					store.setReplyTo({ conversationId, messageId: "new" });
					store.clearReplyTo(conversationId);
					break;
				case "destroyed":
					state.destroyed = true;
					break;
				case "removed":
					state.messages = [];
					break;
			}
			await expect(dispatch(0)).rejects.toThrow("fixture upload refused");
			expect(store.replyTo(conversationId)).toBe(
				change === "new quote" ? "new" : null,
			);
		},
	);
});
