import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";

test.use({ viewport: { width: 390, height: 844 } });

for (const scenario of [
	{ path: "/profile/100001", name: "Report User", source: "profile" },
	{ path: "/chat/100001:123456000", name: "Report Messages", source: "chat" },
]) {
	test(`opens a child-safety report from ${scenario.source} without sending anything`, async ({
		page,
	}) => {
		await installTauriShim(page, { platform: "ios" });
		await page.goto(scenario.path);
		const trigger = page.getByRole("button", {
			name: "Report child safety concern",
		});
		await expect(trigger).toBeVisible();
		await trigger.click();
		const dialog = page.getByRole("dialog", { name: scenario.name });
		await expect(dialog).toBeVisible();
		await expect(
			dialog.getByRole("radio", { name: "Underage" }),
		).toHaveAttribute("aria-checked", "true");
		await expect(
			dialog.getByRole("button", { name: "Submit report" }),
		).toBeEnabled();
		await dialog
			.getByRole("button", { name: "Cancel", exact: true })
			.click();
		await expect(dialog).toHaveCount(0);
		await trigger.click();
		await expect(
			dialog.getByRole("radio", { name: "Underage" }),
		).toHaveAttribute("aria-checked", "true");
	});
}

test("You settings reaches child-safety guidance in the arrow-key order", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await installTauriShim(page, { platform: "macos" });
	await page.goto("/settings");
	const signOut = page.getByRole("button", { name: "Sign out", exact: true });
	await signOut.focus();
	await page.keyboard.press("ArrowDown");
	const report = page.getByRole("button", {
		name: "Report child safety concern",
	});
	await expect(report).toBeFocused();
	await page.keyboard.press("Enter");
	const guide = page.getByRole("dialog", {
		name: "Report a Child Safety Concern",
	});
	await expect(guide).toBeVisible();
	await guide.getByRole("button", { name: "Done", exact: true }).click();
	await expect(guide).toHaveCount(0);
	await expect(report).toBeFocused();
});
