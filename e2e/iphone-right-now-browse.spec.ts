import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim, openGrid } from "./support/app";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 390, height: 844 } });

test("an iPhone Browse tap opens the grid from Right Now even when Back cannot run", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await openGrid(page);
	const grid = page.locator('[data-slot="grid-cells"]');
	const dock = page.getByRole("navigation", { name: "Main", exact: true });
	await expect(grid).toBeVisible();
	await dock.getByRole("link", { name: "Activity" }).tap();
	await expect(page).toHaveURL(/\/right-now(?:\?|$)/);
	await expect(
		page.locator('[data-slot="right-now-scroller"]'),
	).toBeVisible();

	// Make browser history traversal unavailable, as can happen in a webview.
	// Tab selection must still navigate using the link.
	await page.evaluate(() => {
		history.go = () => {
			document.documentElement.dataset.unexpectedHistoryTraversal =
				"true";
		};
	});

	const browse = dock.getByRole("link", { name: "Browse" });
	await browse.tap();
	await expect(page).toHaveURL((url) => url.pathname === "/", {
		timeout: 5000,
	});
	await expect(grid).toBeVisible();
	await expect(browse).toHaveAttribute("aria-current", "page");
	await expect(dock.locator('[aria-current="page"]')).toHaveCount(1);
	await expect(page.locator("html")).not.toHaveAttribute(
		"data-unexpected-history-traversal",
	);
});
