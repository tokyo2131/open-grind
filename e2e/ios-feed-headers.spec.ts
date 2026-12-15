import { expect, test } from "@playwright/test";

import { installTauriShim, openGrid } from "./support/app";

for (const feed of [
	{
		route: "/chat",
		scroller: "conversations-scroller",
		item: 'a[href^="/chat/1"]',
	},
	{ route: "/right-now", scroller: "right-now-scroller", item: "article" },
]) {
	test(`iOS ${feed.route} top controls collapse down and restore up`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 480 });
		await installTauriShim(page, { platform: "ios" });
		if (feed.route === "/right-now") {
			await openGrid(page);
			await page
				.getByRole("navigation", { name: "Main" })
				.getByRole("link", { name: "Activity" })
				.click();
		} else {
			await page.goto(feed.route);
		}
		const list = page.locator(`[data-slot="${feed.scroller}"]`);
		const header = page.locator('[data-slot="collapsing-feed-header"]');
		await expect(list.locator(feed.item).first()).toBeVisible();
		await expect(header).not.toHaveAttribute("inert", "");
		await expect
			.poll(() =>
				list.evaluate((el) => el.scrollHeight - el.clientHeight),
			)
			.toBeGreaterThan(100);
		await list.evaluate((el) => {
			el.scrollTop = 80;
		});
		await expect(header).toHaveAttribute("inert", "");
		await expect
			.poll(() => header.evaluate((el) => el.clientHeight))
			.toBe(0);
		await list.evaluate((el) => {
			el.scrollTop = 35;
		});
		await expect(header).not.toHaveAttribute("inert", "");
		await expect
			.poll(() => header.evaluate((el) => el.clientHeight))
			.toBeGreaterThan(0);
	});
}
