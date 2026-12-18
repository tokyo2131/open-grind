import { describe, expect, it } from "vitest";

import { findTextMatches, HistorySearchCursor } from "./history-search";

const text = (messageId: string, value: string) => ({
	messageId,
	type: "Text",
	body: { text: value },
});

describe("findTextMatches", () => {
	const messages = [
		text("m4", "See you at the CAFÉ"),
		{ messageId: "m3", type: "Image", body: { url: "cafe.jpg" } },
		text("m2", "no match here"),
		text("m1", "which cafe?"),
	];

	it("matches Text messages case- and accent-insensitively, newest first", () => {
		expect(findTextMatches(messages, "Cafe")).toEqual(["m4", "m1"]);
	});

	it("does not surface unsent, pending, failed or duplicate messages", () => {
		const rows = [
			{ ...text("removed", "secret"), unsent: true },
			{ ...text("waiting", "secret"), status: "pending" },
			{ ...text("failed", "secret"), status: "error" },
			{ ...text("confirmed", "secret"), status: "sent" },
			text("removed", "secret"),
			text("confirmed", "secret"),
		];
		expect(findTextMatches(rows, "secret")).toEqual(["confirmed"]);
	});

	it("ignores non-text bodies and blank queries", () => {
		expect(findTextMatches(messages, "jpg")).toEqual([]);
		expect(findTextMatches(messages, "   ")).toEqual([]);
	});
});

describe("HistorySearchCursor", () => {
	it("starts on the newest match and steps older and newer with wraparound", () => {
		const cursor = new HistorySearchCursor();
		cursor.update(["m4", "m2", "m1"]);
		expect(cursor.current).toBe("m4");
		expect(cursor.older()).toBe("m2");
		expect(cursor.older()).toBe("m1");
		expect(cursor.older()).toBe("m4");
		expect(cursor.newer()).toBe("m1");
	});

	it("keeps the current match when older pages add matches", () => {
		const cursor = new HistorySearchCursor();
		cursor.update(["m4", "m2"]);
		cursor.older();
		cursor.update(["m4", "m2", "m0"]);
		expect(cursor.current).toBe("m2");
		expect(cursor.index).toBe(1);
	});

	it("has no current match when nothing matches", () => {
		const cursor = new HistorySearchCursor();
		cursor.update([]);
		expect(cursor.current).toBeNull();
		expect(cursor.older()).toBeNull();
	});
});
