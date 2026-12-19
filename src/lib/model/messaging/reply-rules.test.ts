import { expect, it } from "vitest";

import {
	replyRulesListSchema,
	rulesForOwner,
	suggestedReply,
} from "./reply-rules";
const rule = {
	id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
	pattern: "hello",
	reply: "Hi!",
	enabled: true,
};
const incoming = {
	senderId: 10,
	status: "sent",
	type: "Text",
	unsent: false,
	body: { text: "Hello there" },
};
it("matches the newest incoming text against enabled rules", () => {
	expect(suggestedReply([rule], incoming, 123)).toEqual(rule);
	expect(
		suggestedReply([{ ...rule, enabled: false }], incoming, 123),
	).toBeUndefined();
	expect(
		suggestedReply([rule], { ...incoming, body: { text: "other" } }, 123),
	).toBeUndefined();
});
it.each([
	{ senderId: 123 },
	{ status: "pending" },
	{ unsent: true },
	{ type: "Image" },
	{ body: {} },
])("ignores ineligible messages %j", (patch) => {
	expect(
		suggestedReply([rule], { ...incoming, ...patch }, 123),
	).toBeUndefined();
});
it("isolates rules by account and rejects duplicate rules", () => {
	expect(rulesForOwner({ profileId: 123, rules: [rule] }, 124)).toEqual([]);
	expect(rulesForOwner({ profileId: 123, rules: [rule] }, 123)).toEqual([
		rule,
	]);
	expect(() => replyRulesListSchema.parse([rule, rule])).toThrow();
});
