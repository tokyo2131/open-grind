import { flushSync } from "svelte";
import { beforeEach, describe, expect, it } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import {
	conversationHasOurReply,
	noteConversationReply,
} from "./inbox-replied";

describe("inbox replies", () => {
	beforeEach(() => {
		clearAccountCaches();
	});

	it("remembers a conversation we have answered", () => {
		expect(conversationHasOurReply("1:2")).toBe(false);
		noteConversationReply("1:2");
		expect(conversationHasOurReply("1:2")).toBe(true);
		expect(conversationHasOurReply("3:4")).toBe(false);
	});

	it("invalidates derived readers when a reply is recorded or caches clear", () => {
		const seen: boolean[] = [];
		const leave = $effect.root(() => {
			const hasReply = $derived(conversationHasOurReply("1:2"));
			$effect(() => {
				seen.push(hasReply);
			});
		});

		flushSync();
		expect(seen).toEqual([false]);

		noteConversationReply("1:2");
		flushSync();
		expect(seen).toEqual([false, true]);

		clearAccountCaches();
		flushSync();
		expect(seen).toEqual([false, true, false]);

		leave();
	});
});
