import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { goToRightNow } from "./support/right-now";

async function openRightNow(
	page: import("@playwright/test").Page,
	platform: "ios" | "macos",
) {
	await page.setViewportSize({ width: 390, height: 844 });
	await installTauriShim(page, { platform });
	await goToRightNow(page);
	await expect(
		page.locator('[data-slot="right-now-scroller"] article').first(),
	).toBeVisible();
}

test("iPhone Right Now uses the action shelf and keeps the feed above the dock", async ({
	page,
}) => {
	await openRightNow(page, "ios");
	const shelf = page.locator('[data-slot="right-now-action-shelf"]');
	const list = page.locator('[data-slot="right-now-scroller"]');
	const nav = page.getByRole("navigation", { name: "Main" });
	await expect(shelf).toBeVisible();
	await expect(shelf).not.toHaveCSS("display", "contents");
	const header = page.locator('[data-slot="collapsing-feed-header"]');
	const first = list.locator("article").first();
	const headerBox = await header.boundingBox();
	const firstBox = await first.boundingBox();
	expect(
		headerBox &&
			firstBox &&
			firstBox.y >= headerBox.y + headerBox.height - 1,
	).toBe(true);
	await list.evaluate((el) => {
		el.scrollTop = el.scrollHeight;
	});
	await expect
		.poll(async () => {
			const feed = await list.boundingBox();
			const bar = await shelf.boundingBox();
			const dock = await nav.boundingBox();
			return Boolean(
				feed &&
				bar &&
				dock &&
				feed.y + feed.height <= bar.y + 1 &&
				bar.y + bar.height <= dock.y + 1,
			);
		})
		.toBe(true);
});

test("desktop Right Now does not use the iPhone action shelf", async ({
	page,
}) => {
	await openRightNow(page, "macos");
	const shelf = page.locator('[data-slot="right-now-action-shelf"]');
	await expect(shelf).toHaveCSS("display", "contents");
	await expect(page.locator('[data-slot="right-now-top-fade"]')).toHaveCount(
		0,
	);
});
