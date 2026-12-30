import { expect, test } from "@playwright/test";

import { installTauriShim, openGrid } from "./support/app";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("iPhone Browse shows the quick filters and Online narrows the grid", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await openGrid(page);

	const header = page.locator('[data-slot="browse-header"]');
	await expect(
		header.getByRole("button", { name: "All filters" }),
	).toBeVisible();
	await expect(header.getByRole("button", { name: "Age" })).toBeVisible();
	await expect(
		header.getByRole("button", { name: "Position" }),
	).toBeVisible();
	const online = header.getByRole("button", { name: "Online", exact: true });
	await expect(online).toBeVisible();
	await expect(
		header.getByRole("button", { name: "Right Now", exact: true }),
	).toBeVisible();
	await expect(
		header.getByRole("button", { name: "Fresh", exact: true }),
	).toBeVisible();

	await online.click();
	await expect(online).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator('a[href^="/profile/"]').first()).toBeVisible();
});
