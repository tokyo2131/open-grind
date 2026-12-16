import { expect, type Page } from "@playwright/test";

import { openGrid } from "./app";

export const RIGHT_NOW_FEED_TIMEOUT = 60_000;

export const rightNowJoinPill = (page: Page) =>
	page.getByRole("button", { name: "Join · 3 left" });

export async function openRightNowFromGrid(page: Page): Promise<void> {
	await page.locator('[data-slot="navbar"] [data-dock-tab="activity"]').click();
	await expect(page).toHaveURL(/\/(right-now|interest(?:\/[^/]+)?)$/);
	if (!new URL(page.url()).pathname.endsWith("/right-now")) {
		await page.locator('main a[href="/right-now"], header a[href="/right-now"], [data-fixed-header] a[href="/right-now"]').first().click();
	}
	await expect(page).toHaveURL(/\/right-now$/);
}

export async function goToRightNow(page: Page): Promise<void> {
	await openGrid(page);
	await openRightNowFromGrid(page);
}

export function scrollFeedToBottom(page: Page): Promise<void> {
	return page
		.locator('[data-slot="right-now-scroller"]')
		.evaluate((scroller) => {
			scroller.scrollTop = scroller.scrollHeight;
		});
}
