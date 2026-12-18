import { expect, type Page, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { seedPreferences } from "./support/app-data";

test.use({ isMobile: true });

const ROW = '[data-ios-list] > [data-slot="item"]';

async function openSettings(page: Page, path: string, scale: number) {
	await page.route("https://**/*", (route) => route.abort());
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: { onboardingComplete: true, notificationsEnabled: false },
	});
	await page.goto(path);
	await expect(page.locator(ROW).first()).toBeVisible();
	// Match the web styles supplied by the native Dynamic Type bridge.
	await page.evaluate((textScale) => {
		const root = document.documentElement;
		root.style.setProperty("text-size-adjust", `${textScale * 100}%`);
		root.style.setProperty(
			"-webkit-text-size-adjust",
			`${textScale * 100}%`,
		);
		root.dataset.systemTextScale = String(textScale);
		root.dataset.textScaleTier =
			textScale >= 1.6 ? "accessibility" : "default";
	}, scale);
}

const cases = [
	{
		title: "App Settings at 320px and 200%",
		path: "/settings/app?locale=en-XA",
		width: 320,
		scale: 2,
	},
	{
		title: "Account Settings at 320px and 200%",
		path: "/settings/account?locale=en-XA",
		width: 320,
		scale: 2,
	},
	{
		title: "App Settings at regular size",
		path: "/settings/app",
		width: 430,
		scale: 1,
	},
] as const;

for (const { title, path, width, scale } of cases) {
	test(`${title} keeps grouped-row text and chevrons visible`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 844 });
		await openSettings(page, path, scale);

		const issues = await page.locator(ROW).evaluateAll((rows) =>
			rows.flatMap((row) => {
				const bounds = row.getBoundingClientRect();
				const action = row
					.querySelector('[data-slot="item-actions"] svg')
					?.getBoundingClientRect();
				const leading = row
					.querySelector('[data-slot="item-media"]')
					?.getBoundingClientRect();
				const labels = row.querySelectorAll<HTMLElement>(
					'[data-slot="item-title"], [data-slot="item-description"], [data-slot="language-setting-current"]',
				);
				const problems: string[] = [];
				if (
					bounds.height < 48 ||
					bounds.left < 0 ||
					bounds.right > innerWidth + 1
				)
					problems.push("row edge");
				const style = getComputedStyle(row);
				if (
					[
						style.borderTopWidth,
						style.borderLeftWidth,
						style.borderRightWidth,
					].some((edge) => edge !== "0px")
				)
					problems.push("boxed separator");
				if (
					!leading ||
					!action ||
					Array.from(labels).some((label) => {
						const box = label.getBoundingClientRect();
						return (
							label.scrollWidth > label.clientWidth + 1 ||
							label.scrollHeight > label.clientHeight + 1 ||
							box.left + 1 < leading.right ||
							box.right > action.left + 1
						);
					})
				)
					problems.push("glyph or clipped label");
				return problems.map((problem) => ({
					row: row.textContent?.trim(),
					problem,
				}));
			}),
		);
		expect(issues).toEqual([]);
	});
}
