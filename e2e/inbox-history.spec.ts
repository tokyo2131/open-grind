import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { seedPreferences } from "./support/app-data";
test.use({ viewport: { width: 390, height: 844 } });
test("searches loaded conversations for verified text and exports only the user's messages", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await page.addInitScript(() => {
		Object.defineProperty(window, "isTauri", {
			configurable: true,
			value: true,
		});
		const native = (
			window as unknown as {
				__TAURI_INTERNALS__: {
					invoke: (
						cmd: string,
						args?: unknown,
						opts?: unknown,
					) => unknown;
				};
			}
		).__TAURI_INTERNALS__;
		const fallback = native.invoke;
		native.invoke = (cmd, args, opts) =>
			cmd === "app_lock_status"
				? {
						enabled: false,
						biometrics: false,
						biometricsAvailable: false,
					}
				: fallback(cmd, args, opts);
	});
	await seedPreferences(page, { preferences: { onboardingComplete: true } });
	await page.goto("/chat");
	await page
		.getByRole("button", { name: "Search chat history", exact: true })
		.click();
	const dialog = page.getByRole("dialog", { name: "Search chat history" });
	await dialog
		.getByRole("searchbox", { name: "Search message text" })
		.fill("Hello");
	await dialog
		.getByRole("button", { name: "Search history", exact: true })
		.click();
	await expect(
		dialog
			.getByRole("list", { name: "Verified search results" })
			.getByText("Hello — consectetur adipiscing elit.", { exact: true }),
	).toBeVisible({ timeout: 30000 });
	await dialog
		.getByRole("button", { name: "Export my matching messages" })
		.click();
	await expect(dialog.getByText(/only messages you sent/)).toBeVisible();
	await dialog
		.getByRole("button", { name: "Prepare my message export" })
		.click();
	const raw = await dialog
		.getByLabel("Verified message export JSON")
		.inputValue({ timeout: 30000 });
	expect(raw).toContain("Hello — consectetur adipiscing elit.");
	expect(raw).not.toContain("123456000");
	expect(raw).not.toContain("100001");
	await dialog.getByRole("button", { name: "Close", exact: true }).click();
	await expect(dialog).toHaveCount(0);
});
