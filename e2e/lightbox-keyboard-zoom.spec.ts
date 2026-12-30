import { expect, type Page, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { AVATAR_HOST, serveImages } from "./support/media";

const LIGHTBOX = ".pswp";
const FOUR_PHOTO_PROFILE = "/profile/100004";
const CAROUSEL_ITEM = ".carousel .item[href]";
const ACTIVE_IMAGE =
	'.pswp__item:not([aria-hidden="true"]) .pswp__img:not(.pswp__img--placeholder)';

async function openProfilePhoto(page: Page): Promise<void> {
	await serveImages(page, AVATAR_HOST);
	await installTauriShim(page, { platform: "ios" });
	await page.goto(FOUR_PHOTO_PROFILE);
	await page.locator(CAROUSEL_ITEM).first().click();
	await page.locator(LIGHTBOX).waitFor({ timeout: 30_000 });
	await page.locator(ACTIVE_IMAGE).waitFor({ timeout: 30_000 });
}

function photoWidth(page: Page): Promise<number> {
	return page
		.locator(ACTIVE_IMAGE)
		.evaluate((node) => node.getBoundingClientRect().width);
}

test("keyboard zoom enlarges a photo and 0 restores the fitted size", async ({
	page,
}) => {
	await openProfilePhoto(page);
	const fittedWidth = await photoWidth(page);
	expect(fittedWidth).toBeGreaterThan(0);

	await page.keyboard.press("+");
	await expect.poll(() => photoWidth(page)).toBeGreaterThan(fittedWidth + 8);

	await page.keyboard.press("0");
	await expect.poll(() => photoWidth(page)).toBeLessThan(fittedWidth + 4);
});
