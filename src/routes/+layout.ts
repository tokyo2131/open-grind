import { redirect } from "@sveltejs/kit";

import { getPreferences } from "#lib/app-data/preferences.svelte.ts";
import { screenshotScene } from "#lib/demo/screenshot-scene.ts";
import { hydrateDesktopEntryState } from "#lib/platform/desktop-entry.svelte.ts";
import { hydrateDisguiseState } from "#lib/platform/disguise.svelte.ts";
import { hydrateIosDelivery } from "#lib/push/ios-delivery.svelte.ts";
import { hydrateUpdateCapability } from "#lib/updates/capability.svelte.ts";
import type { LayoutLoad } from "./$types";

export const ssr = false;
export const csr = true;

export const load: LayoutLoad = async ({ url }) => {
	await hydrateUpdateCapability();
	await hydrateDesktopEntryState();
	await hydrateIosDelivery();
	const onboardingComplete = __SCREENSHOTS__
		? !screenshotScene.onboarding
		: __DEMO__ ||
			(await getPreferences()
				.then((preferences) => preferences.onboardingComplete)
				.catch(() => true));

	if (!onboardingComplete && url.pathname !== "/onboarding") {
		redirect(303, "/onboarding");
	}
	if (onboardingComplete && url.pathname === "/onboarding") {
		redirect(303, "/");
	}
	// The icon/settings control is outside onboarding. Do not make the
	// first-run permission flow wait on an unrelated native read.
	if (onboardingComplete) await hydrateDisguiseState();
};
