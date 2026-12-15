import { expect, test } from "@playwright/test";

import { installTauriShim, openGrid } from "./support/app";

for (const feed of [
	{ label: "Inbox", slot: "conversations-scroller" },
	{ label: "Activity", slot: "right-now-scroller" },
]) {
	test(`iPhone-sized touch scroll collapses ${feed.label} without losing its dock`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 393, height: 852 });
		await installTauriShim(page, { platform: "ios" });
		await openGrid(page);
		const dock = page.getByRole("navigation", { name: "Main" });
		await dock.getByRole("link", { name: feed.label }).tap();
		const list = page.locator(`[data-slot="${feed.slot}"]`);
		const header = page.locator('[data-slot="collapsing-feed-header"]');
		await expect(header).toBeVisible();
		await expect(dock).toBeVisible();
		const rect = await list.boundingBox();
		if (!rect) throw new Error("Feed has no touchable surface");
		expect(rect.height).toBeGreaterThan(250);
		const cdp = await page.context().newCDPSession(page);
		const x = Math.round(rect.x + rect.width * 0.64);
		const y = Math.round(rect.y + rect.height * 0.75);
		await cdp.send("Input.dispatchTouchEvent", {
			type: "touchStart",
			touchPoints: [{ x, y }],
		});
		for (let delta = 16; delta <= 208; delta += 16) {
			await cdp.send("Input.dispatchTouchEvent", {
				type: "touchMove",
				touchPoints: [{ x, y: y - delta }],
			});
		}
		await cdp.send("Input.dispatchTouchEvent", {
			type: "touchEnd",
			touchPoints: [],
		});
		await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(20);
		await expect(header).toHaveAttribute("inert", "");
		await expect(dock.getByRole("link", { name: feed.label })).toBeVisible();
		await expect(dock.getByRole("link", { name: "Browse" })).toBeInViewport();
	});
}
