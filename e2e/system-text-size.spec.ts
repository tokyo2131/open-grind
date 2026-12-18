import { expect, type Page, test } from "@playwright/test";

import {
	DEMO_CONVERSATION,
	FIRST_ROUTE_COMPILE_MS,
	installTauriShim,
} from "./support/app";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true });
async function openWithText(
	page: Page,
	path: string,
	percent: number,
	platform: "android" | "ios" = "android",
) {
	await installTauriShim(page, { platform });
	await page.goto(path);
	// A mobile conversation covers the inbox, so its first <main> is hidden.
	// Wait for the visible surface actually exercised by this test.
	const ready =
		path === DEMO_CONVERSATION
			? page.getByRole("textbox", { name: "Write a message" })
			: page.locator('[data-slot="conversations-scroller"]:visible');
	await ready.waitFor({ timeout: FIRST_ROUTE_COMPILE_MS });
	await page.evaluate((size) => {
		document.documentElement.style.setProperty(
			"text-size-adjust",
			`${size}%`,
		);
		document.documentElement.style.setProperty(
			"-webkit-text-size-adjust",
			`${size}%`,
		);
		document.documentElement.dataset.systemTextScale = String(size / 100);
	}, percent);
}

for (const percent of [85, 100, 130, 200]) {
	test(`inbox filters accommodate ${percent}% text`, async ({ page }) => {
		await openWithText(page, "/chat", percent);
		const filter = page
			.getByRole("toolbar", { name: "Conversation filters" })
			.getByRole("button", { name: "Unread" });
		await expect(filter).toBeVisible();
		const dimensions = await filter.evaluate((button) => ({
			height: button.getBoundingClientRect().height,
			line: Number.parseFloat(getComputedStyle(button).lineHeight),
		}));
		expect(dimensions.height).toBeGreaterThanOrEqual(dimensions.line + 8);
	});
}

test("message input keeps room for attachments and stickers at 200%", async ({
	page,
}) => {
	await openWithText(page, DEMO_CONVERSATION, 200);
	const field = page.getByRole("textbox", { name: "Write a message" });
	await expect(field).toBeVisible();
	const bounds = await field.evaluate((box) => {
		const { left, right } = box.getBoundingClientRect();
		const style = getComputedStyle(box);
		return {
			start: left + parseFloat(style.paddingLeft),
			end: right - parseFloat(style.paddingRight),
		};
	});
	const stickers = await page
		.getByRole("button", { name: "GIFs and stickers" })
		.locator("svg")
		.boundingBox();
	const attach = await page
		.getByRole("button", { name: "Add attachment" })
		.locator("svg")
		.boundingBox();
	expect(stickers!.x + stickers!.width).toBeLessThanOrEqual(bounds.start);
	expect(attach!.x).toBeGreaterThanOrEqual(bounds.end);
});

for (const width of [320, 390, 430]) {
	test(`iOS navigation remains reachable at ${width}px and 200% text`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 844 });
		await openWithText(page, "/chat", 200, "ios");
		const nav = page.locator('[data-slot="navbar"]');
		await expect(nav).toBeVisible();
		for (const name of ["Browse", "Activity", "Inbox", "You"]) {
			const tab = nav.getByRole("link", { name, exact: true });
			await expect(tab).toBeVisible();
			const box = await tab.boundingBox();
			expect(box!.width).toBeGreaterThanOrEqual(44);
			expect(box!.height).toBeGreaterThanOrEqual(44);
			expect(box!.x).toBeGreaterThanOrEqual(0);
			expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
		}
	});
}
