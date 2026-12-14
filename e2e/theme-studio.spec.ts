import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { seedPreferences, storedPreferences } from "./support/app-data";

test("previews, saves and reloads a custom palette without changing other preferences", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, { preferences: { units: "imperial" } });
	await page.goto("/settings/app/display");
	const studio = page.locator('[data-slot="appearance"]');
	const nativeGlass = studio.getByRole("switch", {
		name: /^Native Liquid Glass/,
	});
	await expect(nativeGlass).toBeEnabled();
	const glassWasOn = await nativeGlass.isChecked();
	await nativeGlass.click();
	await expect
		.poll(() => storedPreferences(page))
		.toMatchObject({ appearance: { nativeGlass: !glassWasOn } });
	await expect(studio.getByRole("status")).toHaveText(
		/Dock now: Standard glass|Dock is hidden/,
	);
	await studio.getByText("Customize colours", { exact: true }).click();
	const accent = studio.getByLabel("Accent", { exact: true });
	await expect(accent).toBeEnabled();
	await accent.fill("#1c6ca3");
	await expect(studio.locator(".preview")).toHaveCSS("--primary", "#1c6ca3");
	await expect(page.locator("html")).not.toHaveCSS("--primary", "#1c6ca3");
	await studio
		.getByText("Theme name", { exact: true })
		.filter({ visible: true })
		.click();
	await studio.getByLabel("Theme name", { exact: true }).fill("Blue Steel");
	await studio
		.getByRole("button", { name: "Save and apply", exact: true })
		.click();
	await expect(
		studio.getByText("Theme applied.", { exact: true }),
	).toBeVisible();
	await expect
		.poll(() => storedPreferences(page))
		.toMatchObject({
			units: "imperial",
			appearance: {
				accent: "#1c6ca3",
				nativeGlass: !glassWasOn,
				savedThemes: [{ name: "Blue Steel" }],
			},
		});
	await page.reload();
	await expect(
		studio.getByRole("button", { name: "Blue Steel" }),
	).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator("html")).toHaveCSS("--primary", "#1c6ca3");
	await studio
		.getByText("Theme name", { exact: true })
		.filter({ visible: true })
		.click();
	await studio.getByRole("button", { name: "Delete", exact: true }).click();
	await expect(
		studio.getByRole("button", { name: "Blue Steel" }),
	).toBeVisible();
	await studio
		.getByRole("button", { name: "Confirm delete", exact: true })
		.click();
	await expect(
		studio.getByRole("button", { name: "Blue Steel" }),
	).toHaveCount(0);
	await expect
		.poll(() => storedPreferences(page))
		.toMatchObject({ appearance: { savedThemes: [] } });
});
