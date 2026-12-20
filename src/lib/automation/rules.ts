import z from "zod";

import { readDeviceStore, writeDeviceStore } from "#lib/local/device-store.ts";

export const automationTriggers = [
	"new_chat",
	"tap_received",
	"message_received",
] as const;

export const automationActions = ["block", "mute", "send_tap"] as const;

const ruleSchema = z.object({
	id: z.string().min(1),
	enabled: z.boolean(),
	name: z.string().trim().min(1).max(80),
	triggers: z.array(z.enum(automationTriggers)).min(1),
	keywords: z.string().max(400).default(""),
	actions: z.array(z.enum(automationActions)).min(1),
});

const storeSchema = z.object({
	rules: z.array(ruleSchema).max(40).default([]),
	seenMessages: z.array(z.string()).max(2000).default([]),
	seenSenders: z.array(z.number()).max(2000).default([]),
});

export type AutomationRule = z.infer<typeof ruleSchema>;
export type AutomationStore = z.infer<typeof storeSchema>;

const KEY = "automation-rules";

export function readAutomation(): AutomationStore {
	return readDeviceStore(KEY, storeSchema, {
		rules: [],
		seenMessages: [],
		seenSenders: [],
	});
}

export function writeAutomation(store: unknown): void {
	writeDeviceStore(KEY, storeSchema.parse(store));
}

export function upsertAutomationRule(
	rule: Omit<AutomationRule, "id"> & { id?: string },
): AutomationStore {
	const current = readAutomation();
	const nextRule: AutomationRule = {
		...rule,
		id: rule.id ?? crypto.randomUUID(),
	};
	const rules = current.rules.some((existing) => existing.id === nextRule.id)
		? current.rules.map((existing) =>
				existing.id === nextRule.id ? nextRule : existing,
			)
		: [...current.rules, nextRule].slice(-40);
	const next = { ...current, rules };
	writeAutomation(next);
	return next;
}

export function removeAutomationRule(id: string): AutomationStore {
	const current = readAutomation();
	const next = {
		...current,
		rules: current.rules.filter((rule) => rule.id !== id),
	};
	writeAutomation(next);
	return next;
}

export function keywordsOf(rule: AutomationRule): string[] {
	return rule.keywords
		.split(",")
		.map((keyword) => keyword.trim().toLowerCase())
		.filter((keyword) => keyword.length > 0);
}

export function ruleMatchesText(rule: AutomationRule, text: string): boolean {
	const keywords = keywordsOf(rule);
	if (keywords.length === 0) return true;
	const haystack = text.toLowerCase();
	return keywords.some((keyword) => haystack.includes(keyword));
}
