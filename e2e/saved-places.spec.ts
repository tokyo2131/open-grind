import { expect, type Page, test } from "@playwright/test";

import { installTauriShim, openGrid } from "./support/app";
import { seedPreferences, storedPreferences } from "./support/app-data";
import { installGeolocationShim } from "./support/geolocation";
import { gpsSwitch, openChooser } from "./support/gps";

const CHOOSER_AREA = "u09tvw0stsfm";
const SAVED_AREA = "gcw2jpgj6hgz";
const EXAMPLE_PLACE = {
	id: "example",
	name: "Example place",
	geohash: SAVED_AREA,
};

async function openSavedPlaces(page: Page) {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.route("https://**/*", (route) => route.abort());
	await page.route("https://tile.openstreetmap.org/**", (route) =>
		route.fulfill({
			contentType: "image/svg+xml",
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
		}),
	);
	await installTauriShim(page, { platform: "ios" });
	await installGeolocationShim(page);
	await seedPreferences(page, {
		preferences: {
			onboardingComplete: true,
			geohash: CHOOSER_AREA,
			autoUpdateLocation: false,
			savedLocations: [EXAMPLE_PLACE],
		},
	});
	await openGrid(page);
	await openChooser(page);
}

test("naming a saved place does not silently follow a new pin", async ({
	page,
}) => {
	await openSavedPlaces(page);

	const places = page.locator('[data-slot="saved-locations"]');
	const name = places.getByRole("textbox", { name: "Place name" });
	const draft = places.getByRole("button", { name: "Save pin" });
	const save = places.getByRole("button", { name: "Save place" });
	await draft.click();
	await name.fill("Old area draft");
	await places.getByRole("button", { name: "Example place" }).click();
	await expect(save).toBeDisabled();
	await expect(places.getByRole("status")).toHaveText(/The pin moved/);
	await expect(name).toHaveValue("Old area draft");
	expect((await storedPreferences(page))?.savedLocations).toEqual([
		EXAMPLE_PLACE,
	]);

	await draft.click();
	await expect(name).toHaveValue("Example place");
	await name.fill("New name");
	await save.click();
	await expect(
		places.getByRole("button", { name: "New name" }),
	).toBeVisible();
	const persisted = await storedPreferences(page);
	expect(persisted?.savedLocations).toEqual([
		{ ...EXAMPLE_PLACE, name: "New name" },
	]);
	expect(persisted?.geohash).toBe(CHOOSER_AREA);
	expect(persisted?.autoUpdateLocation).toBe(false);
});

test("a saved place does not return over a newer GPS pin when tracking is disabled", async ({
	page,
}) => {
	await openSavedPlaces(page);
	const place = page.getByRole("button", { name: "Example place" });
	await place.click();
	await expect(place).toHaveAttribute("aria-pressed", "true");
	const gps = gpsSwitch(page);
	await gps.click();
	await expect(gps).toHaveAttribute("data-state", "checked");
	await expect(page.locator("path.leaflet-interactive")).toBeVisible();
	await expect(place).toHaveAttribute("aria-pressed", "false");
	await gps.click();
	await expect(gps).toHaveAttribute("data-state", "unchecked");
	await expect(page.locator(".leaflet-marker-icon")).toBeVisible();
	await expect(place).toHaveAttribute("aria-pressed", "false");

	await page.keyboard.press("Escape");
	await expect(gps).not.toBeVisible();
	await openChooser(page);
	await expect(gps).toHaveAttribute("data-state", "unchecked");
	await expect(place).toHaveAttribute("aria-pressed", "false");
	const persisted = await storedPreferences(page);
	expect(persisted?.geohash).toBe(CHOOSER_AREA);
	expect(persisted?.autoUpdateLocation).toBe(false);
});
