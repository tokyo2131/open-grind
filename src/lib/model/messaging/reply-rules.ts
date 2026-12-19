import z from "zod";

export const REPLY_RULE_LIMIT = 30;
export const replyRuleSchema = z.strictObject({
	id: z.uuid(),
	pattern: z.string().trim().min(1).max(100),
	reply: z.string().trim().min(1).max(500),
	enabled: z.boolean(),
});
export const replyRulesListSchema = z
	.array(replyRuleSchema)
	.max(REPLY_RULE_LIMIT)
	.refine(
		(rules) => new Set(rules.map((rule) => rule.id)).size === rules.length,
	);
export const replyRulesSchema = z
	.strictObject({
		profileId: z.int().positive(),
		rules: replyRulesListSchema,
	})
	.nullable()
	.catch(null)
	.default(null);
export type ReplyRule = z.infer<typeof replyRuleSchema>;
export function rulesForOwner(
	data: z.infer<typeof replyRulesSchema> | undefined,
	owner: number,
): readonly ReplyRule[] {
	return owner > 0 && data?.profileId === owner ? data.rules : [];
}
type Candidate = {
	senderId: number;
	status: string;
	type: string;
	unsent?: boolean;
	body?: unknown;
};
export function suggestedReply(
	rules: readonly ReplyRule[],
	newest: Candidate | undefined,
	owner: number,
): ReplyRule | undefined {
	if (
		owner <= 0 ||
		!newest ||
		newest.senderId === owner ||
		newest.senderId <= 0 ||
		newest.status !== "sent" ||
		newest.unsent ||
		newest.type !== "Text"
	)
		return;
	const text = z.object({ text: z.string() }).safeParse(newest.body);
	if (!text.success) return;
	const lower = text.data.text.toLocaleLowerCase();
	return rules.find(
		(rule) =>
			rule.enabled && lower.includes(rule.pattern.toLocaleLowerCase()),
	);
}
