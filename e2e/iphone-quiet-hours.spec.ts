import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { DEMO_GEOHASH, installTauriShim } from "./support/app";
import { seedPreferences, storedPreferences } from "./support/app-data";

test.use({
	baseURL: DEV_SERVER_URL,
	viewport: { width: 360, height: 640 },
	timezoneId: "Europe/London",
});

test("quiet hours only begin after saving, persist and leave existing privacy preferences unchanged", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await page.clock.setFixedTime(new Date("2026-12-17T23:30:00Z"));
	await installTauriShim(page, { platform: "ios" });
	await page.route("https://**", (route) => route.abort());
	await seedPreferences(page, {
		preferences: {
			geohash: DEMO_GEOHASH,
			onboardingComplete: true,
			stayOnline: true,
			revealMessageRead: true,
			revealProfileViews: true,
		},
	});
	await page.goto("/settings/app/privacy");
	const schedule = page.getByRole("region", { name: "Quiet hours" });
	await schedule.getByRole("button", { name: "Set quiet hours" }).click();
	await schedule.getByLabel("Start time").fill("21:30");
	await schedule.getByLabel("End time").fill("07:15");
	expect((await storedPreferences(page))?.quietHours ?? null).toBeNull();
	await schedule.getByRole("button", { name: "Save quiet hours" }).click();
	await expect(schedule.getByRole("status")).toHaveText(
		"Every day, 21:30 to 07:15. Quiet hours are active.",
	);
	await page.reload();
	await expect(schedule.getByRole("status")).toHaveText(
		"Every day, 21:30 to 07:15. Quiet hours are active.",
	);
	expect(await storedPreferences(page)).toMatchObject({
		quietHours: { startMinute: 1290, endMinute: 435 },
		stayOnline: true,
		revealMessageRead: true,
		revealProfileViews: true,
	});
	await schedule
		.getByRole("button", { name: "Turn off quiet hours" })
		.click();
	await expect(
		schedule.getByRole("button", { name: "Set quiet hours" }),
	).toBeVisible();
	expect(await storedPreferences(page)).toMatchObject({
		quietHours: null,
		stayOnline: true,
		revealMessageRead: true,
		revealProfileViews: true,
	});
});
