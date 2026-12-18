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
	normalizeQuickReplies,
	phrasesForOwner,
} from "#lib/model/messaging/quick-replies.ts";

export function quickRepliesFor(owner: number): readonly string[] {
	if (!preferencesLoaded()) return [];
	return phrasesForOwner(preferencesSnapshot().quickReplies, owner);
}

export async function editQuickReplies(
	owner: number,
	update: (current: readonly string[]) => readonly string[],
): Promise<boolean> {
	const epoch = accountEpoch();
	const current = () => owner > 0 && isAccountEpochCurrent(epoch);
	if (!current()) return false;
	let saved = false;
	await updatePreferences((prefs) => {
		if (!current()) throw new Error("Account changed");
		const phrases = normalizeQuickReplies(
			update(phrasesForOwner(prefs.quickReplies, owner)),
		);
		saved = true;
		return {
			quickReplies: phrases.length ? { profileId: owner, phrases } : null,
		};
	}, current);
	return saved && current();
}
