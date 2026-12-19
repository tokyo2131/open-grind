import {
	accountEpoch,
	isAccountEpochCurrent,
} from "#lib/api/account-caches.ts";
import {
	preferencesLoaded,
	preferencesSnapshot,
	updatePreferences,
} from "#lib/app-data/preferences.svelte.ts";
import {
	type ReplyRule,
	replyRulesListSchema,
	rulesForOwner,
} from "#lib/model/messaging/reply-rules.ts";
export function replyRulesFor(owner: number): readonly ReplyRule[] {
	return preferencesLoaded()
		? rulesForOwner(preferencesSnapshot().replyRules, owner)
		: [];
}
export async function editReplyRules(
	owner: number,
	edit: (rules: readonly ReplyRule[]) => readonly ReplyRule[],
): Promise<boolean> {
	const epoch = accountEpoch();
	const current = () => owner > 0 && isAccountEpochCurrent(epoch);
	if (!current()) return false;
	let saved = false;
	await updatePreferences((prefs) => {
		if (!current()) throw new Error("Account changed");
		const rules = replyRulesListSchema.parse(
			edit(rulesForOwner(prefs.replyRules, owner)),
		);
		saved = true;
		return {
			replyRules: rules.length ? { profileId: owner, rules } : null,
		};
	}, current);
	return saved && current();
}
