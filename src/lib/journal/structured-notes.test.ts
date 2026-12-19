import { expect, it } from "vitest";

import type { JournalEntry } from "./private-journal";
import {
	decodeJournalNote,
	encodeJournalNote,
	filterJournalEntries,
} from "./structured-notes";

it("preserves unstructured notes and malformed old markers", () => {
	for (const note of ["legacy note", "NGJ1:hello", ""]) {
		expect(encodeJournalNote({ label: "", detail: "", note })).toBe(note);
		expect(decodeJournalNote(note)).toEqual({
			label: "",
			detail: "",
			note,
		});
	}
});
it("round trips structured private entries including Unicode", () => {
	const note = {
		label: "Example 📝",
		detail: "Recorded result",
		note: "Private note",
	};
	expect(decodeJournalNote(encodeJournalNote(note))).toEqual(note);
});
it("filters by category, searches all recorded fields, and sorts by occurrence", () => {
	const rows: JournalEntry[] = [
		{
			id: 1,
			details: {
				category: "medication",
				occurredAtMs: 1,
				note: encodeJournalNote({
					label: "Example",
					detail: "Recorded",
					note: "",
				}),
			},
		},
		{
			id: 2,
			details: { category: "test", occurredAtMs: 2, note: "Example" },
		},
		{
			id: 3,
			details: {
				category: "appointment",
				occurredAtMs: 3,
				note: "Other",
			},
		},
	];
	expect(
		filterJournalEntries(rows, "all", "EXAMPLE").map((r) => r.id),
	).toEqual([2, 1]);
	expect(
		filterJournalEntries(rows, "medication", "recorded").map((r) => r.id),
	).toEqual([1]);
	expect(filterJournalEntries(rows, "all", "").map((r) => r.id)).toEqual([
		3, 2, 1,
	]);
});
