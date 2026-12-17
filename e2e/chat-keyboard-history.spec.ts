import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";

test.use({ viewport: { width: 360, height: 640 } });

test("keyboard paging loads older chat messages and keeps focus through the last page", async ({
	page,
}) => {
	await page.route("https://**/*", (route) => route.abort());
	await page.clock.setFixedTime(new Date("2026-12-15T12:00:00Z"));
	await installTauriShim(page, { platform: "ios" });
	await page.addInitScript(() => {
		// Suppress the automatic trigger only: the test must exercise
		// keyboard activation, not a page loaded before the keypress.
		window.IntersectionObserver = class extends IntersectionObserver {
			override observe(target: Element) {
				if (!target.matches('[data-slot="older-messages-sentinel"]'))
					super.observe(target);
			}
		};
	});
	await page.goto("/chat/100333:123456000");
	const rows = page.locator(
		'[data-slot="messages-scroller"] [data-slot="message"]',
	);
	await expect(rows.first()).toBeAttached();
	const oldest = page.getByText("Backlog message 1", { exact: true });
	await expect(oldest).toHaveCount(0);
	const load = page.getByRole("button", {
		name: "Load older messages",
		exact: true,
	});
	await expect(load).toBeVisible();
	await load.focus();
	await expect(load).toBeFocused();
	const end = page.getByRole("button", {
		name: "Beginning of conversation",
		exact: true,
	});

	for (
		let pageNumber = 0;
		pageNumber < 12 && !(await end.count());
		pageNumber++
	) {
		const before = await rows.count();
		await expect(load).toHaveAttribute("aria-disabled", "false");
		await load.press("Enter");
		await expect
			.poll(
				async () =>
					(await rows.count()) > before || (await end.count()) === 1,
			)
			.toBe(true);
		await expect(
			page.getByRole("button", {
				name: /^(Load older messages|Beginning of conversation)$/,
			}),
		).toBeFocused();
	}
	await expect(oldest).toBeAttached();
	await expect(rows).toHaveCount(80);
	await expect(end).toHaveAttribute("aria-disabled", "true");
	const total = await rows.count();
	await end.press("Enter");
	await expect(rows).toHaveCount(total);
	await expect(end).toBeFocused();
});

test("the compact conversation header offers history before entering the message list", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await page.route("https://**/*", (route) => route.abort());
	await page.clock.setFixedTime(new Date("2026-12-15T12:00:00Z"));
	await installTauriShim(page, { platform: "ios" });
	await page.addInitScript(() => {
		window.IntersectionObserver = class extends IntersectionObserver {
			override observe(target: Element) {
				if (!target.matches('[data-slot="older-messages-sentinel"]'))
					super.observe(target);
			}
		};
	});
	await page.goto("/chat/100333:123456000");
	const nav = page.getByRole("navigation", { name: "Conversation" });
	const load = nav.getByRole("button", { name: "Load older messages" });
	await expect(load).toBeVisible();
	await expect(load).toBeInViewport();
	await expect
		.poll(() => nav.evaluate((el) => el.scrollWidth - el.clientWidth))
		.toBe(0);

	await nav.getByRole("link", { name: "Back to Inbox" }).focus();
	await page.keyboard.press("Tab");
	await expect(load).toBeFocused();
	const scroller = page.locator('[data-slot="messages-scroller"]');
	await expect(
		scroller.getByRole("button", { name: "Load older messages" }),
	).toHaveCount(0);
	const rows = scroller.locator('[data-slot="message"]');
	const before = await rows.count();
	await page.keyboard.press("Enter");
	await expect.poll(() => rows.count()).toBeGreaterThan(before);
	await expect(
		nav.getByRole("button", {
			name: /^(Load older messages|Beginning of conversation)$/,
		}),
	).toBeFocused();
});
