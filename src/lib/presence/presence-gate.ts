import {
	preferencesLoaded,
	preferencesSnapshot,
} from "#lib/app-data/preferences.svelte.ts";
import { pushDeeplinkAhead } from "#lib/push/opening-deeplink.ts";
import {
	presencePreferencePending,
	presencePreferenceRevision,
} from "./presence-preferences";
import { quietHoursActive } from "./quiet-hours";

export function staysOnline(): boolean {
	if (presencePreferencePending() || !preferencesLoaded()) return false;
	const { incognitoMode, stayOnline, quietHours } = preferencesSnapshot();
	return stayOnline && !incognitoMode && !quietHoursActive(quietHours);
}

// A preflight waiting on GPS or a location lease cannot resume after a pause,
// even if the user switches Stay online back on before it returns.
export function pendingPresenceIsCurrent(): () => boolean {
	const revision = presencePreferenceRevision();
	return () => revision === presencePreferenceRevision() && staysOnline();
}

export async function showsOnReturn({
	viewActive,
}: {
	viewActive: boolean;
}): Promise<boolean> {
	return viewActive && !(await pushDeeplinkAhead());
}
