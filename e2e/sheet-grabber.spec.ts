import { expect, test } from "@playwright/test";

import { openBrowse } from "./support/profile-pager";

test("the iPhone filter sheet shows a grabber and closes on a downward swipe", async ({
	page,
}) => {
	await openBrowse(page, { platform: "ios" });
	await page.getByRole("button", { name: "All filters" }).click();
	const sheet = page.locator('[data-slot="sheet-content"]');
	await expect(sheet).toBeVisible();
	const grabber = sheet.locator('[data-slot="sheet-grabber"]');
	await expect(grabber).toBeVisible();

	const box = await grabber.boundingBox();
	if (!box) throw new Error("grabber has no box");
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2, box.y + 120, { steps: 8 });
	await page.mouse.up();

	await expect(sheet).toHaveCount(0);
});
