import { expect, test } from "@playwright/test";

import { installTauriShim, openGrid } from "./support/app";

test("Activity has no heavy footer and the last row clears the dock", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await installTauriShim(page, { platform: "ios" });
	await openGrid(page);
	const nav = page.getByRole("navigation", { name: "Main" });
	await page.goto("/interest/views");
	await expect(page.getByRole("tab", { name: "Views" })).toBeVisible();
	const scroller = page.locator(".pull-scroller").first();
	await expect(scroller).toBeVisible();
	await expect(page.locator("footer")).toHaveCount(0);
	await scroller.evaluate((el) => {
		el.scrollTop = el.scrollHeight;
	});
	await expect
		.poll(async () => {
			const last = scroller.locator(":scope > div > *").last();
			const item = await last.boundingBox();
			const dock = await nav.boundingBox();
			return Boolean(item && dock && item.y + item.height <= dock.y + 1);
		})
		.toBe(true);
});
