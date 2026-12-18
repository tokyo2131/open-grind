import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";

test.use({ viewport: { width: 320, height: 690 } });

for (const [buildVersion, expected] of [
	["0.5.4", "Nightgilt · 0.5.4"],
	[null, "Nightgilt"],
	["0.1.0-rc.2-dev", "Nightgilt"],
] as const) {
	test(`iPhone uses valid installed version ${buildVersion ?? "(none)"} and not the development package`, async ({
		page,
	}) => {
		await page.route("https://**/*", (route) => route.abort());
		await installTauriShim(page, {
			platform: "ios",
			commands: {
				"plugin:app|version": "0.1.0-rc.2-dev",
				ios_release_version: buildVersion,
			},
		});
		await page.goto("/settings");
		await expect(page.locator('[data-slot="me-version"]')).toHaveText(
			expected,
		);
	});
}
