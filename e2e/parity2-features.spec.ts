import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { seedPreferences, storedPreferences } from "./support/app-data";

test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ page }) => {
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: { onboardingComplete: true, hapticFeedback: true },
	});
});
test("portable backup previews and persists explicitly restored settings", async ({
	page,
}) => {
	await page.goto("/settings/app/privacy");
	const backup = page.locator('[data-slot="portable-backup"]');
	await backup.getByText("Portable backup", { exact: true }).click();
	await backup.getByRole("button", { name: "Generate backup" }).click();
	const raw = await backup
		.getByLabel("Backup text (copy to save)")
		.inputValue();
	const data = JSON.parse(raw) as { haptics: boolean };
	expect(data.haptics).toBe(true);
	data.haptics = false;
	await backup.getByLabel("Paste backup JSON").fill(JSON.stringify(data));
	await backup.getByRole("button", { name: "Preview restore" }).click();
	await expect(backup.getByText(/Restore will replace/)).toBeVisible();
	await backup.getByRole("button", { name: "Confirm restore" }).click();
	await expect(
		backup.getByText("Backup restored", { exact: true }),
	).toBeVisible();
	await expect
		.poll(async () => (await storedPreferences(page))?.hapticFeedback)
		.toBe(false);
});
test("reply rules create, edit, disable and delete persistently", async ({
	page,
}) => {
	await page.goto("/settings/app/privacy");
	const rules = page.locator('[data-slot="reply-rules"]');
	await rules.getByText("Reply rules", { exact: true }).click();
	await rules.getByLabel("When message contains").fill("hello");
	await rules.getByLabel("Suggested reply").fill("Hi!");
	await rules.getByRole("button", { name: "Add rule" }).click();
	await expect(rules.getByText("Hi!", { exact: true })).toBeVisible();
	await page.reload();
	await rules.getByText("Reply rules", { exact: true }).click();
	await expect(rules.getByText("Hi!", { exact: true })).toBeVisible();
	await rules.getByRole("button", { name: "Edit rule" }).click();
	await rules.getByLabel("Suggested reply").fill("Hi there!");
	await rules.getByRole("button", { name: "Update rule" }).click();
	await expect(rules.getByText("Hi there!", { exact: true })).toBeVisible();
	await rules.getByRole("checkbox", { name: "hello" }).uncheck();
	await expect
		.poll(async () => (await storedPreferences(page))?.replyRules)
		.toMatchObject({ rules: [{ reply: "Hi there!", enabled: false }] });
	await rules.getByRole("button", { name: "Delete", exact: true }).click();
	await expect
		.poll(async () => (await storedPreferences(page))?.replyRules)
		.toBeNull();
});

test("Inbox exposes the provider Right Now request queue", async ({ page }) => {
	await page.goto("/chat");
	await page
		.getByRole("button", { name: "Right Now Requests", exact: true })
		.click();
	const dialog = page.getByRole("dialog", { name: "Right Now Requests" });
	await expect(
		dialog.getByText(/Pending requests received on your Right Now posts/),
	).toBeVisible();
});
