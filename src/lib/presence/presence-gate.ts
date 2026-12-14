import {
	preferencesLoaded,
	preferencesSnapshot,
} from "#lib/app-data/preferences.svelte.ts";
import { pushDeeplinkAhead } from "#lib/push/opening-deeplink.ts";

export function staysOnline(): boolean {
	if (!preferencesLoaded()) return false;
	const { incognitoMode, stayOnline } = preferencesSnapshot();
	return stayOnline && !incognitoMode;
}

export async function showsOnReturn({
	viewActive,
}: {
	viewActive: boolean;
}): Promise<boolean> {
	return viewActive && !(await pushDeeplinkAhead());
}
