import { expect, type Page, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { seedPreferences, storedPreferences } from "./support/app-data";

test.use({ isMobile: true, viewport: { width: 390, height: 844 } });

async function open(page: Page, path: string) {
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: { onboardingComplete: true, blurPhotos: false },
	});
	await page.goto(path);
}

async function rowStyle(page: Page) {
	const row = page.locator('[data-ios-list] > [data-slot="item"]').first();
	await expect(row).toBeVisible();
	return row.evaluate((element) => {
		const title = element.querySelector('[data-slot="item-title"]');
		const style = getComputedStyle(element);
		const titleStyle = title ? getComputedStyle(title) : null;
		return {
			fontSize: titleStyle?.fontSize ?? "",
			fontWeight: titleStyle?.fontWeight ?? "",
			paddingInline: style.paddingInlineStart,
			minHeight: style.minHeight,
		};
	});
}

test("Account Settings and App Settings share row type, spacing, and the You dock", async ({
	page,
}) => {
	await open(page, "/settings/app");
	const app = await rowStyle(page);
	await expect(
		page
			.getByRole("navigation", { name: "Main" })
			.getByRole("link", { name: "You" }),
	).toHaveAttribute("aria-current", "page");

	await page.goto("/settings/account");
	const account = await rowStyle(page);
	expect(account).toEqual(app);
	await expect(
		page
			.getByRole("navigation", { name: "Main" })
			.getByRole("link", { name: "You" }),
	).toHaveAttribute("aria-current", "page");

	await page.goto("/settings/app/display");
	await expect(
		page
			.getByRole("navigation", { name: "Main" })
			.getByRole("link", { name: "You" }),
	).toHaveAttribute("aria-current", "page");
	await expect(page.locator("[data-ios-list]")).toBeVisible();
});

test("a Display switch stays off after reload", async ({ page }) => {
	await open(page, "/settings/app/display");
	const blur = page.getByRole("switch", { name: /^Blur photos/ });
	await expect(blur).toBeEnabled();
	await blur.click();
	await expect
		.poll(async () => (await storedPreferences(page))?.blurPhotos)
		.toBe(true);
	await page.reload();
	await expect(
		page.getByRole("switch", { name: /^Blur photos/ }),
	).toBeChecked();
});
