import z from "zod";

export const QUICK_REPLY_LIMIT = 100;
export const QUICK_REPLY_LENGTH = 500;
export const quickReplySchema = z
	.string()
	.trim()
	.min(1)
	.max(QUICK_REPLY_LENGTH);
export const quickRepliesSchema = z
	.object({
		profileId: z.int().positive(),
		phrases: z
			.array(quickReplySchema)
			.max(QUICK_REPLY_LIMIT)
			.transform((values) => [...new Set(values)]),
	})
	.nullable()
	.catch(null)
	.default(null);

export function normalizeQuickReplies(lines: readonly string[]): string[] {
	const phrases = [
		...new Set(lines.map((line) => line.trim()).filter(Boolean)),
	];
	return z.array(quickReplySchema).max(QUICK_REPLY_LIMIT).parse(phrases);
}
export function phrasesForOwner(
	data: z.infer<typeof quickRepliesSchema>,
	owner: number,
): readonly string[] {
	return owner > 0 && data?.profileId === owner ? data.phrases : [];
}
