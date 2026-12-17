import { expect, type Page, test } from "@playwright/test";

import { coarsenGeohash, encodeGeohash } from "../src/lib/model/geohash";
import { installTauriShim, openGrid } from "./support/app";
import {
	installPersistentAppData,
	storedPreferences,
} from "./support/app-data";
import {
	installGeolocationShim,
	positionRequestCount,
	setGeolocation,
	setPageVisibility,
} from "./support/geolocation";
import {
	enableTracking,
	gpsSwitch,
	gridReady,
	installGpsHarness,
	launchGrid,
	locationButton,
	openChooser,
	PAST_INTERACTIVE_REUSE_MS,
	profileTile,
	relaunch,
	saveButton,
	toast,
	trackingDot,
} from "./support/gps";

test.beforeEach(() => {
	test.setTimeout(300_000);
});

async function storedGeohash(page: Page): Promise<string | null> {
	const preferences = await storedPreferences(page);
	return (preferences?.geohash as string | undefined) ?? null;
}

test("detecting the location turns on automatic updates and explains it", async ({
	page,
}) => {
	await installGpsHarness(page);
	await page.goto("/");
	const useCurrent = page.getByRole("button", {
		name: "Use current location",
	});
	await useCurrent.waitFor({ timeout: 120_000 });
	await useCurrent.click();

	await expect(toast(page)).toContainText(
		"Your location now updates automatically using GPS",
	);
	await expect(gridReady(page)).toBeVisible({ timeout: 60_000 });
	await expect(trackingDot(page)).toHaveCount(1);
});

test("the toggle only takes effect once Save is pressed", async ({ page }) => {
	await launchGrid(page);
	await expect(trackingDot(page)).toHaveCount(0);

	await openChooser(page);
	await gpsSwitch(page).click();
	await expect(gpsSwitch(page)).toHaveAttribute("data-state", "checked");
	await page.keyboard.press("Escape");
	await expect(trackingDot(page)).toHaveCount(0);

	await openChooser(page);
	await expect(gpsSwitch(page)).toHaveAttribute("data-state", "unchecked");
	await gpsSwitch(page).click();
	await saveButton(page).click();
	await expect(trackingDot(page)).toHaveCount(1);
});

test("the marker sits inside the location button, 4x4", async ({ page }) => {
	await launchGrid(page);
	await enableTracking(page);

	const dotBox = (await trackingDot(page).boundingBox())!;
	const buttonBox = (await locationButton(page).boundingBox())!;
	expect(Math.round(dotBox.width)).toBe(4);
	expect(Math.round(dotBox.height)).toBe(4);
	expect(dotBox.x).toBeGreaterThan(buttonBox.x);
	expect(dotBox.y).toBeGreaterThan(buttonBox.y);
	expect(dotBox.x + dotBox.width).toBeLessThan(buttonBox.x + buttonBox.width);
});

test("turning tracking back off clears the marker", async ({ page }) => {
	await launchGrid(page);
	await enableTracking(page);

	await openChooser(page);
	await gpsSwitch(page).click();
	await expect(gpsSwitch(page)).toHaveAttribute("data-state", "unchecked");
	await saveButton(page).click();
	await expect(trackingDot(page)).toHaveCount(0);
});

test("a refused permission explains itself and leaves the toggle off", async ({
	page,
}) => {
	await launchGrid(page);
	await setGeolocation(page, {
		permission: "prompt",
		promptResult: "denied",
	});

	await openChooser(page);
	await gpsSwitch(page).click();

	await expect(toast(page)).toContainText("Location permission denied");
	await expect(gpsSwitch(page)).toHaveAttribute("data-state", "unchecked");
	await page.keyboard.press("Escape");
	await expect(trackingDot(page)).toHaveCount(0);
});

test("a relaunch shows skeletons and holds the cells for the fresh fix", async ({
	page,
}) => {
	await launchGrid(page);
	await enableTracking(page);

	await setGeolocation(page, { delayMs: 6000 });
	await relaunch(page);

	await expect(gridReady(page)).toBeVisible({ timeout: 60_000 });
	await expect.poll(() => positionRequestCount(page)).toBeGreaterThan(0);
	expect(await profileTile(page).count()).toBe(0);

	await expect(profileTile(page).first()).toBeVisible({ timeout: 60_000 });
	await expect(trackingDot(page)).toHaveCount(1);
});

test("a hung fix still lets the grid through", async ({ page }) => {
	await launchGrid(page);
	await enableTracking(page);

	await setGeolocation(page, { hang: true });
	await relaunch(page);

	await expect(profileTile(page).first()).toBeVisible({ timeout: 60_000 });
});

test("a permission revoked between launches turns tracking off for good", async ({
	page,
}) => {
	await launchGrid(page);
	await enableTracking(page);

	await setGeolocation(page, { permission: "denied" });
	await relaunch(page);

	await expect(toast(page)).toContainText("Location permission denied");
	await expect(gridReady(page)).toBeVisible({ timeout: 60_000 });
	await expect(trackingDot(page)).toHaveCount(0);

	await openChooser(page);
	await expect(gpsSwitch(page)).toHaveAttribute("data-state", "unchecked");
});

test("a reconcile-driven refresh re-requests GPS and follows the move", async ({
	page,
}) => {
	await launchGrid(page);
	await enableTracking(page);

	await setGeolocation(page, { fail: true });
	await relaunch(page);
	await expect(profileTile(page).first()).toBeVisible({ timeout: 60_000 });
	const before = await storedGeohash(page);

	const moved = { lat: 52.5245, lon: 13.405 };
	await setGeolocation(page, {
		fail: false,
		coords: { latitude: moved.lat, longitude: moved.lon },
	});
	await setPageVisibility(page, "hidden");
	await setPageVisibility(page, "visible");

	await expect
		.poll(async () => await storedGeohash(page), { timeout: 20_000 })
		.toBe(coarsenGeohash(encodeGeohash(moved)));
	expect(before).not.toBe(coarsenGeohash(encodeGeohash(moved)));
	await expect(gridReady(page)).toBeVisible();
	expect(await profileTile(page).count()).toBeGreaterThan(0);
});

test("returning to the foreground after moving re-samples a recent fix", async ({
	page,
}) => {
	await launchGrid(page);
	await enableTracking(page);

	await page.waitForTimeout(PAST_INTERACTIVE_REUSE_MS);
	const moved = { lat: 52.5245, lon: 13.405 };
	await setGeolocation(page, {
		coords: { latitude: moved.lat, longitude: moved.lon },
	});
	await setPageVisibility(page, "hidden");
	await setPageVisibility(page, "visible");

	await expect
		.poll(async () => await storedGeohash(page), { timeout: 20_000 })
		.toBe(coarsenGeohash(encodeGeohash(moved)));
	expect(await profileTile(page).count()).toBeGreaterThan(0);
});

test("iOS Browse keeps a paged scroll offset after an automatic GPS move", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await installPersistentAppData(page);
	await installGeolocationShim(page);
	await openGrid(page);
	await enableTracking(page);
	const scroller = page.locator('[data-slot="grid-scroller"]');
	await expect(profileTile(page).first()).toBeVisible();

	const firstPageBottom = await scroller.evaluate(
		(el) => el.scrollHeight - el.clientHeight,
	);
	expect(firstPageBottom).toBeGreaterThan(300);
	await scroller.evaluate((el) => {
		el.scrollTop = el.scrollHeight;
	});
	await expect
		.poll(() =>
			scroller.evaluate((el) => el.scrollHeight - el.clientHeight),
		)
		.toBeGreaterThan(firstPageBottom + 200);
	const deepTop = firstPageBottom + 150;
	await scroller.evaluate((el, top) => {
		el.scrollTop = top;
	}, deepTop);
	await expect
		.poll(() => scroller.evaluate((el) => el.scrollTop))
		.toBeGreaterThan(firstPageBottom + 100);

	const moved = { lat: 52.522, lon: 13.405 };
	const movedCell = coarsenGeohash(encodeGeohash(moved));
	expect(await storedGeohash(page)).not.toBe(movedCell);
	await page.waitForTimeout(PAST_INTERACTIVE_REUSE_MS);
	await setGeolocation(page, {
		coords: { latitude: moved.lat, longitude: moved.lon },
	});
	await setPageVisibility(page, "hidden");
	await setPageVisibility(page, "visible");
	await expect
		.poll(() => storedGeohash(page), { timeout: 20_000 })
		.toBe(movedCell);
	// The new cell is stored before the replacement grid has loaded. Wait
	// for the completed refresh, not merely for the GPS write.
	await expect(
		page.getByRole("status").filter({ hasText: /^Refreshed$/ }),
	).toBeAttached();
	expect(
		Math.abs((await scroller.evaluate((el) => el.scrollTop)) - deepTop),
	).toBeLessThanOrEqual(12);
});

test("deep iOS Browse keeps its scroll geometry after the GPS replay limit", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await installPersistentAppData(page);
	await installGeolocationShim(page);
	await openGrid(page);
	await enableTracking(page);
	const scroller = page.locator('[data-slot="grid-scroller"]');
	const grid = page.locator('[data-slot="grid-cells"]');
	await expect(profileTile(page).first()).toBeVisible();

	const height = () => scroller.evaluate((element) => element.scrollHeight);
	const firstHeight = await height();
	for (let loaded = 1; loaded < 6; loaded++) {
		const before = await height();
		await scroller.evaluate((element) => {
			element.scrollTop = element.scrollHeight;
		});
		await expect.poll(height).toBeGreaterThan(before + firstHeight / 2);
	}

	const deepTop = (await height()) - 2000;
	await scroller.evaluate((element, y) => {
		element.scrollTop = y;
	}, deepTop);
	const scrollTop = () => scroller.evaluate((element) => element.scrollTop);
	await expect.poll(scrollTop).toBe(deepTop);
	const moved = { lat: 52.522, lon: 13.405 };
	const movedCell = coarsenGeohash(encodeGeohash(moved));
	expect(await storedGeohash(page)).not.toBe(movedCell);
	await page.waitForTimeout(PAST_INTERACTIVE_REUSE_MS);
	await setGeolocation(page, {
		coords: { latitude: moved.lat, longitude: moved.lon },
	});
	await setPageVisibility(page, "hidden");
	await setPageVisibility(page, "visible");
	await expect.poll(() => storedGeohash(page)).toBe(movedCell);
	await expect(grid).toHaveAttribute("data-refilling", "true");
	expect(Math.abs((await scrollTop()) - deepTop)).toBeLessThanOrEqual(12);
	// The old profiles are not still painted at this depth.
	await expect(profileTile(page)).toHaveCount(0);

	const next = page.getByRole("button", {
		name: "Load more nearby profiles",
	});
	await next.click();
	await expect(next).toBeEnabled();
	await expect(grid).toHaveAttribute("data-refilling", "true");
	expect(Math.abs((await scrollTop()) - deepTop)).toBeLessThanOrEqual(12);
	// The second page fills the saved depth and removes the continuation.
	// Opening it from a keyboard should land on a newly visible profile.
	await next.focus();
	await page.keyboard.press("Enter");
	await expect(grid).not.toHaveAttribute("data-refilling", "true");
	await expect(
		grid.locator('a[href^="/profile/"]:focus-visible'),
	).toHaveCount(1);
	expect(Math.abs((await scrollTop()) - deepTop)).toBeLessThanOrEqual(12);
});
