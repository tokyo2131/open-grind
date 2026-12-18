import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { DEMO_GEOHASH, installTauriShim, openGrid } from "./support/app";
import { seedPreferences, storedPreferences } from "./support/app-data";
import { answerDemoRequests } from "./support/demo-faults";
import { serveImages } from "./support/media";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 360, height: 640 } });

test("location search preserves focus and closes blank results on a compact iPhone", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			geohash: DEMO_GEOHASH,
			autoUpdateLocation: false,
			onboardingComplete: true,
		},
	});
	await serveImages(page, "https://tile.openstreetmap.org/**");
	const places = await answerDemoRequests(page, {
		pathPrefix: "/v3/places/search?",
		status: 200,
		body: {
			places: [
				{
					name: "Example Quays",
					address: "Synthetic location",
					lat: 53.47,
					lon: -2.28,
					importance: 1,
				},
			],
		},
	});
	await openGrid(page);
	await places.start();
	await page.getByRole("button", { name: "Change location" }).click();
	const dialog = page.getByRole("dialog", { name: "Choose Location" });
	const search = dialog.getByRole("combobox");
	await search.fill("Example");
	const result = dialog.getByRole("option", { name: /Example Quays/ });
	await expect(result).toBeVisible();

	await search.evaluate((input) => {
		input.blur();
		input.focus();
	});
	// Cross the delayed blur boundary after focus has already returned.
	await page.waitForTimeout(300);
	await expect(search).toBeFocused();
	await expect(search).toHaveAttribute("aria-expanded", "true");
	await expect(result).toBeVisible();
	expect(await places.hits()).toBe(1);

	await search.fill("   ");
	await search.press("ArrowDown");
	await expect(search).toHaveAttribute("aria-expanded", "false");
	await expect(result).toBeHidden();
	expect(await places.hits()).toBe(1);

	await search.fill("Example again");
	await expect(result).toBeVisible();
	await expect(search).toHaveAttribute("aria-expanded", "true");
	expect(await places.hits()).toBe(2);

	const beforePick = await storedPreferences(page);
	expect(typeof beforePick?.geohash).toBe("string");
	await result.click();
	await expect(search).toHaveAttribute("aria-expanded", "false");
	expect(await storedPreferences(page)).toMatchObject({
		geohash: beforePick?.geohash,
		autoUpdateLocation: false,
	});
	await expect(
		dialog.getByRole("button", { name: "Save", exact: true }),
	).toBeInViewport();
});

test("an empty place search keeps the map unchanged and the keyboard focused", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			geohash: DEMO_GEOHASH,
			autoUpdateLocation: false,
			onboardingComplete: true,
		},
	});
	await page.route("https://**", (route) => route.abort());
	await serveImages(page, "https://tile.openstreetmap.org/**");
	const places = await answerDemoRequests(page, {
		pathPrefix: "/v3/places/search?",
		status: 200,
		body: { places: [] },
	});
	await openGrid(page);
	await places.start();
	await page.getByRole("button", { name: "Change location" }).click();
	const dialog = page.getByRole("dialog", { name: "Choose Location" });
	const search = dialog.getByRole("combobox");
	const before = await storedPreferences(page);
	await search.fill("Synthetic no match");
	await expect(dialog.getByRole("status")).toHaveText("No Results");
	await expect(search).toBeFocused();
	await search.press("ArrowDown");
	await search.press("Enter");
	await expect(dialog.getByRole("option")).toHaveCount(0);
	await expect(dialog).toBeVisible();
	expect(await places.hits()).toBe(1);
	expect(await storedPreferences(page)).toMatchObject({
		geohash: before?.geohash,
		autoUpdateLocation: false,
	});
});
