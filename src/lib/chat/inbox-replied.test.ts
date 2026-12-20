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
});
