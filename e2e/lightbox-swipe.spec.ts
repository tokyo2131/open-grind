import { expect, type Page, test } from "@playwright/test";

import { installTauriShim, TrustedTouch } from "./support/app";
import { AVATAR_HOST, serveImages } from "./support/media";

const LIGHTBOX = ".pswp";
const CAROUSEL_ITEM = ".carousel .item[href]";
const ACTIVE_IMAGE =
	'.pswp__item:not([aria-hidden="true"]) .pswp__img:not(.pswp__img--placeholder)';

async function openProfilePhoto(page: Page): Promise<void> {
	await serveImages(page, AVATAR_HOST);
	await installTauriShim(page, { platform: "ios" });
	await page.goto("/profile/100004");
	await page.locator(CAROUSEL_ITEM).first().click();
	await page.locator(LIGHTBOX).waitFor({ timeout: 30_000 });
	await page.locator(ACTIVE_IMAGE).waitFor({ timeout: 30_000 });
}

test("swiping the lightbox shows the next photo", async ({ page }) => {
	await openProfilePhoto(page);
	const before = await page.locator(ACTIVE_IMAGE).getAttribute("src");
	const box = await page.locator(LIGHTBOX).boundingBox();
	if (!box) throw new Error("lightbox has no box");
	const y = box.y + box.height / 2;
	const touch = await TrustedTouch.attach(page);
	await touch.drag(
		page,
		{ x: box.x + box.width * 0.8, y },
		{ x: box.x + box.width * 0.2, y },
	);
	await expect
		.poll(async () => page.locator(ACTIVE_IMAGE).getAttribute("src"))
		.not.toBe(before);
});
