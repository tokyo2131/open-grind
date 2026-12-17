import { isAccountEpochCurrent } from "#lib/api/account-caches.ts";
import {
	isProfileViewable,
	onProfileViewabilityChange,
} from "#lib/api/users/profile-viewability.ts";
import {
	preferencesLoaded,
	preferencesSnapshot,
} from "#lib/app-data/preferences.svelte.ts";
import { mayShowSavedThread } from "#lib/chat/archive-thread-visibility.ts";
import { appLockCanShowContent } from "#lib/platform/app-lock.svelte.ts";

export function canShowSavedTextView(
	ready: boolean,
	account: number,
	ourProfileId: number,
	peerId: number,
	conversationId: string,
): boolean {
	const hidden = preferencesSnapshot().hiddenInbox;
	return (
		ready &&
		preferencesLoaded() &&
		appLockCanShowContent() &&
		isAccountEpochCurrent(account) &&
		isProfileViewable(peerId) &&
		mayShowSavedThread(hidden, ourProfileId, conversationId)
	);
}

export function watchSavedTextView({
	peerId,
	onViewability,
	close,
}: {
	peerId: () => number;
	onViewability: (viewable: boolean) => void;
	close: () => void;
}): () => void {
	const release = onProfileViewabilityChange(({ profileId, viewable }) => {
		if (profileId === peerId()) onViewability(viewable);
	});
	const hide = () => {
		if (document.hidden) close();
	};
	document.addEventListener("visibilitychange", hide);
	window.addEventListener("pagehide", close);
	return () => {
		release();
		document.removeEventListener("visibilitychange", hide);
		window.removeEventListener("pagehide", close);
	};
}
