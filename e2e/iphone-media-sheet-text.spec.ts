import { expect, test } from "@playwright/test";

import { openComposerSheet, SELECTABLE_MEDIA_TILE } from "./support/drawer";

test.use({ isMobile: true, viewport: { width: 320, height: 740 } });

test("large attachment tabs never overlap the send action after changing text size", async ({
	page,
}) => {
	test.setTimeout(90_000);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openComposerSheet(page, {
		trigger: "Add attachment",
		platform: "ios",
		stretchPanel: false,
	});
	const bar = page.locator('[data-slot="media-sheet-tab-bar"]');
	const action = page.locator('[data-slot="sheet-actions"] button').last();
	await page.locator(SELECTABLE_MEDIA_TILE).first().click();
	await expect(action).toBeVisible();
	const buttons = bar.getByRole("tab");
	await expect(buttons).toHaveCount(3);
	const getMetrics = () =>
		bar.evaluate((node) => {
			const action = document.querySelector(
				'[data-slot="sheet-actions"]',
			);
			const rect = node.getBoundingClientRect();
			return {
				height: rect.height,
				top: rect.top,
				actionBottom:
					action?.getBoundingClientRect().bottom ??
					Number.POSITIVE_INFINITY,
			};
		});
	const standard = await getMetrics();
	expect(standard.actionBottom).toBeLessThanOrEqual(standard.top);
	await page.evaluate(() => {
		const root = document.documentElement;
		root.dataset.systemTextScale = "2";
		root.dataset.textScaleTier = "accessibility";
		// Chromium does not apply iOS Dynamic Type at this viewport.
		// Measure a real two-line label box without rescaling the spacing unit.
		const style = document.createElement("style");
		style.textContent =
			'[data-slot="media-sheet-tab-bar"] [role="tab"] { font-size: 25px; line-height: 1.35; min-height: 96px; }';
		document.head.append(style);
	});
	await expect
		.poll(async () => (await getMetrics()).height)
		.toBeGreaterThan(standard.height + 20);
	await expect
		.poll(async () => {
			const large = await getMetrics();
			return large.top - large.actionBottom;
		})
		.toBeGreaterThanOrEqual(0);
	for (const tab of await buttons.all()) {
		await expect(tab).toBeInViewport({ ratio: 1 });
	}
});
