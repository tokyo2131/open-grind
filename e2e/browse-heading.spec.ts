import { expect, test } from "@playwright/test";

import { ensureGridLocation, installTauriShim } from "./support/app";

test("Browse exposes a page heading outside the iPhone layout", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "macos" });
	await page.goto("/");
	await page.getByRole("navigation", { name: "Main" }).waitFor();
	await ensureGridLocation(page);
	await expect(
		page.getByRole("heading", { level: 1, name: "Nearby" }),
	).toBeAttached();
});
