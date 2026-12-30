import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";

test("the iPhone conversation search field stays wide enough to read", async ({
	page,
}) => {
	test.setTimeout(90_000);
	await installTauriShim(page, { platform: "ios" });
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/chat/100001:123456000");
	await page.getByRole("button", { name: "Search messages" }).click();
	const field = page.getByRole("searchbox", {
		name: "Search this conversation",
	});
	await expect(field).toBeVisible();
	const box = await field.boundingBox();
	expect(box?.width ?? 0).toBeGreaterThan(120);
});
