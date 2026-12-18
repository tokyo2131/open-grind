import z from "zod";

export const HIDDEN_INBOX_LIMIT = 1000;

export const hiddenConversationSchema = z.object({
	id: z.string().min(1).max(256),
	name: z.string().max(180),
});
export type HiddenConversation = z.infer<typeof hiddenConversationSchema>;

export const hiddenInboxSchema = z
	.object({
		profileId: z.int().positive(),
		entries: z
			.array(hiddenConversationSchema)
			.max(HIDDEN_INBOX_LIMIT)
			.transform((entries) => [
				...new Map(entries.map((entry) => [entry.id, entry])).values(),
			]),
	})
	.nullable()
	.catch(null)
	.default(null);

export function updateHiddenConversations(
	previous: readonly HiddenConversation[],
	entries: readonly HiddenConversation[],
	hide: boolean,
): HiddenConversation[] {
	const next = new Map(previous.map((entry) => [entry.id, entry]));
	for (const { id, name } of entries) {
		if (hide)
			next.set(
				id,
				hiddenConversationSchema.parse({
					id,
					name: name.trim().slice(0, 180),
				}),
			);
		else next.delete(id);
	}
	if (next.size > HIDDEN_INBOX_LIMIT)
		throw new Error("Hidden Inbox limit reached");
	return [...next.values()];
}
