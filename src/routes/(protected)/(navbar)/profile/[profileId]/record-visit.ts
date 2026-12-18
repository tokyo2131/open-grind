import { registerAccountCache } from "#lib/api/account-caches.ts";
import { showErrorToast } from "#lib/api/error-toast.ts";
import { recordProfileView } from "#lib/api/interest/views.ts";
import {
	getPreferences,
	profileViewSharingAllowed,
} from "#lib/app-data/preferences.svelte.ts";
import { t } from "#lib/i18n/index.ts";
import { quietHoursActive } from "#lib/presence/quiet-hours.ts";
import { now } from "#lib/util/clock.ts";

const visitedProfileIds = new Set<number>();
let visitGeneration = 0;

registerAccountCache({ reset: forgetProfileVisits });

export function forgetProfileVisits(): void {
	visitGeneration++;
	visitedProfileIds.clear();
}

export async function recordProfileVisit({
	profileId,
	ourProfileId,
}: {
	profileId: number;
	ourProfileId: number;
}): Promise<void> {
	if (!Number.isFinite(profileId) || profileId === ourProfileId) return;
	if (visitedProfileIds.has(profileId)) return;
	visitedProfileIds.add(profileId);
	const generation = visitGeneration;
	const requestedAt = now();
	const current = () => generation === visitGeneration;
	try {
		const { incognitoMode, revealProfileViews, quietHours } =
			await getPreferences();
		if (
			!current() ||
			incognitoMode ||
			!revealProfileViews ||
			quietHoursActive(quietHours, requestedAt) ||
			!profileViewSharingAllowed()
		)
			return;
		await recordProfileView({ profileId });
	} catch (error) {
		if (!current()) return;
		console.error(error);
		showErrorToast({
			label: t("profile.visit.errors.recordFailed"),
			error,
		});
	}
}
