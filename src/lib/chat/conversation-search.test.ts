import { describe, expect, it } from "vitest";

import { matchesConversationSearch } from "./conversation-search";

const jose = { name: "José", preview: { text: "See you at Café Olé" } };

describe("conversation search", () => {
	it("matches everything for an empty or blank query", () => {
		expect(matchesConversationSearch(jose, "")).toBe(true);
		expect(matchesConversationSearch(jose, "   ")).toBe(true);
	});

	it("matches the name ignoring case and accents", () => {
		expect(matchesConversationSearch(jose, "jose")).toBe(true);
		expect(matchesConversationSearch(jose, "JOSÉ")).toBe(true);
		expect(
			matchesConversationSearch({ name: "Ana María" }, "ana  maria"),
		).toBe(true);
	});

	it("matches the last message preview too", () => {
		expect(matchesConversationSearch(jose, "cafe ole")).toBe(true);
	});

	it("rejects a conversation that matches neither", () => {
		expect(matchesConversationSearch(jose, "pedro")).toBe(false);
		expect(
			matchesConversationSearch({ name: "Sam", preview: null }, "x"),
		).toBe(false);
		expect(
			matchesConversationSearch(
				{ name: "Sam", preview: { text: null } },
				"x",
			),
		).toBe(false);
	});
});
