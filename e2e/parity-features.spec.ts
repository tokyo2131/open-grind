import { expect, test } from "@playwright/test";

import { DEMO_CONVERSATION, installTauriShim, openGrid } from "./support/app";
import { seedPreferences, storedPreferences } from "./support/app-data";
import { installGeolocationShim } from "./support/geolocation";
import { openChooser } from "./support/gps";

test.use({ viewport: { width: 390, height: 844 } });

test("Explore keeps the nearby location and restores nearby browsing", async ({
	page,
}) => {
	await page.route("https://**/*", (route) => route.abort());
	await installTauriShim(page, { platform: "ios" });
	await installGeolocationShim(page);
	const home = "u09tvw0stsfm";
	const destination = "gcw2jpgj6hgz";
	await seedPreferences(page, {
		preferences: {
			onboardingComplete: true,
			geohash: home,
			autoUpdateLocation: false,
			savedLocations: [
				{
					id: "explore-test",
					name: "Explore destination",
					geohash: destination,
				},
			],
		},
	});
	await openGrid(page);
	await openChooser(page);
	await page
		.getByRole("button", { name: "Explore destination", exact: true })
		.click();
	await page
		.getByRole("button", { name: "Explore here", exact: true })
		.click();
	await expect
		.poll(async () => (await storedPreferences(page))?.exploreGeohash)
		.toBe(destination);
	expect((await storedPreferences(page))?.geohash).toBe(home);
	await expect(page.getByText("Exploring", { exact: true })).toBeVisible();
	await openChooser(page);
	await page
		.getByRole("button", { name: "Return to nearby", exact: true })
		.click();
	await expect
		.poll(async () => (await storedPreferences(page))?.exploreGeohash)
		.toBeNull();
	expect((await storedPreferences(page))?.geohash).toBe(home);
});

test("Quick replies persist and insert only into the unsent composer draft", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, { preferences: { onboardingComplete: true } });
	await page.goto("/settings/app/privacy");
	const settings = page.locator('[data-slot="quick-replies-settings"]');
	await settings
		.getByLabel("New phrase", { exact: true })
		.fill("Hello, hope you're well");
	await settings
		.getByRole("button", { name: "Add phrase", exact: true })
		.click();
	await expect(
		settings.getByText("Hello, hope you're well", { exact: true }),
	).toBeVisible();
	await page.reload();
	await expect(
		settings.getByText("Hello, hope you're well", { exact: true }),
	).toBeVisible();
	await page.goto(DEMO_CONVERSATION);
	await page
		.getByRole("button", { name: "Quick replies", exact: true })
		.click();
	await page
		.getByRole("button", {
			name: "Insert: Hello, hope you're well",
			exact: true,
		})
		.click();
	await expect(page.locator("textarea").last()).toHaveValue(
		"Hello, hope you're well",
	);
	await expect(
		page
			.locator('[data-slot="message"]')
			.filter({ hasText: "Hello, hope you're well" }),
	).toHaveCount(0);
});
