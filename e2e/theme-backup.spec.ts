import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { seedPreferences, storedPreferences } from "./support/app-data";

test("a reviewed theme backup merges and survives reload without applying it", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	const original = {
		id: "original-preset",
		name: "Original",
		background: "#123456",
		accent: "#f4e3ab",
		glass: "#eeeecc",
	};
	const appearance = {
		preset: "custom",
		background: original.background,
		accent: original.accent,
		glass: original.glass,
		savedThemes: [original],
		activeThemeId: original.id,
		nativeGlass: false,
	};
	const restored = {
		name: "Restored preset",
		background: "#240032",
		accent: "#fef4d0",
		glass: "#c6afe6",
	};
	await seedPreferences(page, {
		preferences: { appearance, appearanceMode: "system" },
	});
	await page.goto("/settings/app/display");
	const panel = page
		.locator("details")
		.filter({
			has: page
				.locator("summary")
				.and(page.getByText("Theme backup", { exact: true })),
		});
	await panel.locator("summary").click();
	const input = panel.getByRole("textbox", {
		name: "Paste theme backup JSON",
	});
	await input.fill(
		JSON.stringify({
			format: "nightgilt-theme-presets",
			version: 1,
			themes: [restored],
		}),
	);
	await panel.getByRole("button", { name: "Preview import" }).click();
	await expect(panel.getByText(restored.name, { exact: true })).toBeVisible();
	expect(await storedPreferences(page)).toMatchObject({ appearance });
	await panel.getByRole("button", { name: "Import these presets" }).click();

	await expect(
		panel.getByText("Presets imported. Your current theme is unchanged."),
	).toBeVisible();
	await expect(input).toBeFocused();
	await expect
		.poll(() => storedPreferences(page))
		.toMatchObject({
			appearance: { ...appearance, savedThemes: [original, restored] },
			appearanceMode: "system",
		});
	await page.reload();
	await expect(
		page.getByRole("button", { name: original.name, exact: true }),
	).toHaveAttribute("aria-pressed", "true");
	await expect(
		page.getByRole("button", { name: restored.name, exact: true }),
	).toHaveAttribute("aria-pressed", "false");
});
