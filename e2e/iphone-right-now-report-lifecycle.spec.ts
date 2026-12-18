import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { DEMO_GEOHASH, installTauriShim } from "./support/app";
import { seedPreferences } from "./support/app-data";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { serveDemoImages } from "./support/media";
import { goToRightNow, openRightNowFromGrid } from "./support/right-now";

type ReportFixture = { release?: () => void; hold: boolean };

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 360, height: 640 } });

test("an abandoned report check cannot announce itself over Browse", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			geohash: DEMO_GEOHASH,
			onboardingComplete: true,
			autoUpdateLocation: false,
		},
	});
	await serveDemoImages(page.context());
	await page.addInitScript(() => {
		const fixture: ReportFixture = { hold: true };
		Object.assign(window, {
			__reportLifecycle: fixture,
			__demoFault: ({
				path,
				method,
			}: {
				path: string;
				method: string;
			}) => {
				if (
					!/^\/v(?:3\.1|4)\/flags\/\d+$/.test(path) ||
					method !== "GET"
				)
					return;
				if (!fixture.hold) return { status: 404, body: null };
				fixture.hold = false;
				return new Promise((resolve) => {
					fixture.release = () =>
						resolve({
							status: 200,
							body: { status: "PENDING", createTime: null },
						});
				});
			},
		});
	});
	await routeDemoThroughFaultHook(page);
	await goToRightNow(page);
	const reportButton = page
		.locator('[data-slot="right-now-post"]')
		.getByRole("button", { name: "Report post", exact: true })
		.first();
	await reportButton.click();
	await page.waitForFunction(() => {
		const fixture = Reflect.get(
			window,
			"__reportLifecycle",
		) as ReportFixture;
		return fixture.release !== undefined;
	});

	await page.locator('[data-slot="navbar"] [data-dock-tab="browse"]').click();
	await expect(page).toHaveURL(/\/$/);
	await page.evaluate(async () => {
		const fixture = Reflect.get(
			window,
			"__reportLifecycle",
		) as ReportFixture;
		fixture.release?.();
		await new Promise(requestAnimationFrame);
	});
	await expect(
		page.getByText("Already reported", { exact: true }),
	).toHaveCount(0);
	await expect(page.getByRole("dialog", { name: "Report post" })).toHaveCount(
		0,
	);

	await openRightNowFromGrid(page);
	await reportButton.click();
	await expect(
		page.getByRole("dialog", { name: "Report post" }),
	).toBeVisible();
});
