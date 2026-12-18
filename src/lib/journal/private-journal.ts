import { invoke } from "@tauri-apps/api/core";
import z from "zod";

export const journalCategories = [
	"medication",
	"encounter",
	"test",
	"appointment",
] as const;
export const journalNoteMaxBytes = 1024;

const detailsSchema = z.strictObject({
	category: z.enum(journalCategories),
	occurredAtMs: z.int().min(0).max(253_402_300_799_999),
	note: z
		.string()
		.refine(
			(note) =>
				new TextEncoder().encode(note).length <= journalNoteMaxBytes,
		),
});

const entrySchema = z.strictObject({
	id: z.int().positive(),
	details: detailsSchema,
});

const viewSchema = z.strictObject({ ticket: z.uuid(), enabled: z.boolean() });

export type JournalDetails = z.infer<typeof detailsSchema>;
export type JournalEntry = z.infer<typeof entrySchema>;

export const privateJournal = {
	async open() {
		return viewSchema.parse(await invoke("private_journal_open"));
	},
	close(ticket: string) {
		return invoke<void>("private_journal_close", { ticket });
	},
	enable(ticket: string) {
		return invoke<void>("private_journal_enable", { ticket });
	},
	erase(ticket: string) {
		return invoke<void>("private_journal_erase", { ticket });
	},
	async list(ticket: string) {
		return z
			.array(entrySchema)
			.max(512)
			.parse(await invoke("private_journal_list", { ticket }));
	},
	async add(ticket: string, details: JournalDetails) {
		return entrySchema.parse(
			await invoke("private_journal_add", {
				ticket,
				details: detailsSchema.parse(details),
			}),
		);
	},
	async remove(ticket: string, id: number) {
		return z
			.literal(true)
			.parse(
				await invoke("private_journal_remove", {
					ticket,
					id: z.int().positive().parse(id),
				}),
			);
	},
};
