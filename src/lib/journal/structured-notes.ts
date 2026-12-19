import z from "zod";

import { type JournalEntry, journalNoteMaxBytes } from "./private-journal";
// Serialized format marker, never rendered as UI text.
// eslint-disable-next-line no-restricted-syntax
const prefix = "NGJ1:";
const structured = z.strictObject({
	label: z.string().max(100),
	detail: z.string().max(100),
	note: z.string().max(journalNoteMaxBytes),
});

export type StructuredNote = z.infer<typeof structured>;
export function encodeJournalNote(value: StructuredNote): string {
	const parsed = structured.parse(value);
	return parsed.label.trim() || parsed.detail.trim()
		? prefix + JSON.stringify(parsed)
		: parsed.note;
}
export function decodeJournalNote(note: string): StructuredNote {
	try {
		if (note.startsWith(prefix))
			return structured.parse(JSON.parse(note.slice(prefix.length)));
	} catch {
		/* Preserve legacy notes that happen to start with the marker. */
	}
	return { label: "", detail: "", note };
}
export function filterJournalEntries(
	rows: readonly JournalEntry[],
	category: JournalEntry["details"]["category"] | "all",
	query: string,
): JournalEntry[] {
	const needle = query.trim().toLocaleLowerCase();
	return rows
		.filter((row) => {
			if (category !== "all" && row.details.category !== category)
				return false;
			const { label, detail, note } = decodeJournalNote(row.details.note);
			return (
				!needle ||
				[label, detail, note].some((text) =>
					text.toLocaleLowerCase().includes(needle),
				)
			);
		})
		.toSorted(
			(a, b) =>
				b.details.occurredAtMs - a.details.occurredAtMs || b.id - a.id,
		);
}
