import { expect, test } from "@playwright/test";

import { FIRST_ROUTE_COMPILE_MS, installTauriShim } from "./support/app";
import {
	installPersistentAppData,
	storedPreferences,
} from "./support/app-data";
import { row, rows, WIDE } from "./support/chat-stack";

test("a hidden conversation stays out of Inbox after reload and can be restored", async ({
	page,
}) => {
	await page.setViewportSize(WIDE);
	await installTauriShim(page, { platform: "macos" });
	await installPersistentAppData(page);
	await page.goto("/chat");
	const source = rows(page).nth(1);
	await source.waitFor({ timeout: FIRST_ROUTE_COMPILE_MS });
	const href = (await source.getAttribute("href"))!;
	await source.click({ button: "right" });
	await page.getByRole("menuitem", { name: "Hide from Inbox" }).click();
	const hidden = row(page, { href });
	await expect(hidden).toHaveCount(0);
	await expect
		.poll(async () => (await storedPreferences(page))?.hiddenInbox)
		.toMatchObject({ entries: [{ id: expect.any(String) }] });

	await page.reload();
	const manager = page.getByRole("button", { name: "Hidden conversations" });
	await expect(manager).toBeVisible({ timeout: FIRST_ROUTE_COMPILE_MS });
	await expect(hidden).toHaveCount(0);
	await manager.click();
	const dialog = page.getByRole("dialog", { name: "Hidden conversations" });
	await dialog.getByRole("button", { name: /^Show .* in Inbox$/ }).click();
	await expect(dialog.getByText("No hidden conversations.")).toBeVisible();
	await expect
		.poll(async () => (await storedPreferences(page))?.hiddenInbox)
		.toBeNull();
	await dialog.getByRole("button", { name: "Close", exact: true }).click();
	await expect(hidden).toBeVisible();
});
