import { expect, test } from "@playwright/test";

import { installTauriShim, openGrid } from "./support/app";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("the iPhone Filters sheet uses switches and a close control", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await openGrid(page);
	await page.getByRole("button", { name: "All filters" }).click();
	const sheet = page.getByRole("dialog");
	await expect(sheet.getByRole("heading", { name: "Filters" })).toBeVisible();
	await expect(
		sheet.getByRole("switch", { name: "Favorites", exact: true }),
	).toBeVisible();
	await expect(sheet.getByRole("button", { name: "Close" })).toBeVisible();
	const edges = await sheet
		.getByRole("switch")
		.evaluateAll((nodes) =>
			nodes.map((node) => Math.round(node.getBoundingClientRect().right)),
		);
	expect(edges.length).toBeGreaterThan(4);
	expect(Math.max(...edges) - Math.min(...edges)).toBeLessThanOrEqual(1);
	await sheet.getByRole("button", { name: "Close" }).click();
	await expect(sheet).toHaveCount(0);
});
