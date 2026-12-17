import { expect, test } from "@playwright/test";

import { installTauriShim, openGrid, TrustedTouch } from "./support/app";
import { AVATAR_HOST, CHAT_MEDIA_HOST, serveImages } from "./support/media";
import { goToRightNow, rightNowJoinPill } from "./support/right-now";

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

for (const route of ["/chat", "/right-now"] as const) {
	test(`iOS ${route} a list swipe releases stale header focus`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 480 });
		await installTauriShim(page, { platform: "ios" });
		if (route === "/chat") await page.goto(route);
		else {
			await openGrid(page);
			await page
				.getByRole("navigation", { name: "Main" })
				.getByRole("link", { name: "Activity" })
				.click();
		}
		const inbox = route === "/chat";
		const list = page.locator(
			inbox
				? '[data-slot="conversations-scroller"]'
				: '[data-slot="right-now-scroller"]',
		);
		const header = page.locator('[data-slot="collapsing-feed-header"]');
		const control = inbox
			? header.getByRole("searchbox")
			: header.getByRole("button").first();
		await expect
			.poll(() =>
				list.evaluate((el) => el.scrollHeight - el.clientHeight),
			)
			.toBeGreaterThan(100);
		await page.keyboard.press("Tab");
		await control.focus();
		await expect(control).toBeFocused();
		await list.evaluate((el) => {
			el.scrollTop = 30;
		});
		await expect(header).not.toHaveAttribute("inert", "");
		await list.evaluate((el) => {
			el.scrollTop = 0;
		});
		await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBe(0);
		const touch = await TrustedTouch.attach(page);
		const box = (await list.boundingBox())!;
		const x = box.x + box.width / 2;
		const y = box.y + box.height * 0.78;
		await touch.drag(
			page,
			{ x, y },
			{ x, y: y - 108 },
			{ steps: 12, holdMs: 40 },
		);
		await expect
			.poll(() => list.evaluate((el) => el.scrollTop))
			.toBeGreaterThan(25);
		await expect(header).toHaveAttribute("inert", "");
		await expect(control).not.toBeFocused();
	});
}

test("iOS Activity keeps its action shelf and final feed item above the dock", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await installTauriShim(page, { platform: "ios" });
	await openGrid(page);
	const nav = page.getByRole("navigation", { name: "Main" });
	await nav.getByRole("link", { name: "Activity" }).click();
	const shelf = page.locator('[data-slot="right-now-action-shelf"]');
	const list = page.locator('[data-slot="right-now-scroller"]');
	await expect(shelf).toBeVisible();
	await expect(list.locator("article").first()).toBeVisible();
	await list.evaluate((el) => {
		el.scrollTop = el.scrollHeight;
	});
	await expect
		.poll(async () => {
			const a = await list.boundingBox();
			const b = await shelf.boundingBox();
			const c = await nav.boundingBox();
			return Boolean(
				a &&
				b &&
				c &&
				a.y + a.height <= b.y + 1 &&
				b.y + b.height <= c.y + 1,
			);
		})
		.toBe(true);
	await expect(
		page.locator('[data-slot="right-now-join-clearance"]'),
	).toHaveCount(0);
});

test("iOS Activity restores the header after its sheet closes over a reset feed", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 480 });
	await page.route("https://**/*", (route) => route.abort());
	await serveImages(page, AVATAR_HOST);
	await serveImages(page, CHAT_MEDIA_HOST);
	await installTauriShim(page, { platform: "ios" });
	await goToRightNow(page);
	const list = page.locator('[data-slot="right-now-scroller"]');
	const header = page.locator('[data-slot="collapsing-feed-header"]');
	await expect(list.locator("article").first()).toBeVisible();
	await expect
		.poll(() =>
			list.evaluate((node) => node.scrollHeight - node.clientHeight),
		)
		.toBeGreaterThan(100);
	await list.evaluate((node) => {
		node.scrollTop = 90;
	});
	await expect(header).toHaveAttribute("inert", "");

	await rightNowJoinPill(page).click();
	await page
		.getByRole("alertdialog")
		.getByRole("button", { name: "Join now" })
		.click();
	const sheet = page.getByRole("dialog", { name: "Right Now" });
	await expect(sheet).toBeVisible();
	await expect(header).toHaveAttribute("inert", "");
	await list.evaluate((node) => {
		node.scrollTop = 0;
		node.dispatchEvent(new Event("scroll"));
	});
	await expect.poll(() => list.evaluate((node) => node.scrollTop)).toBe(0);
	await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();
	await expect(header).not.toHaveAttribute("inert", "");
	await expect(
		header.getByRole("button", { name: "Change location" }),
	).toBeVisible();
});
