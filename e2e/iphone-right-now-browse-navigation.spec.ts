import { expect, test } from "@playwright/test";

import { installTauriShim, openGrid } from "./support/app";
import { seedPreferences } from "./support/app-data";

test.use({ viewport: { width: 390, height: 844 } });

test("Right Now can return to the loaded Browse grid on iPhone", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			onboardingComplete: true,
			appearance: { preset: "nightgilt", nativeGlass: false },
		},
	});
	await openGrid(page);
	const dock = page.locator('[data-slot="navbar-dock"]');
	await dock.getByRole("link", { name: "Activity", exact: true }).click();
	await expect(page).toHaveURL(/\/right-now$/);
	await expect(dock.locator('[aria-current="page"]')).toHaveCount(1);
	await dock.getByRole("link", { name: "Browse", exact: true }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(
		page.locator('[data-slot="grid-cells"] a[href^="/profile/"]').first(),
	).toBeVisible();
	await expect(dock.locator('[aria-current="page"]')).toHaveCount(1);
	await expect(
		dock.getByRole("link", { name: "Browse", exact: true }),
	).toHaveAttribute("aria-current", "page");
});
