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

test("switches Light, Dark, and System without rewriting the selected custom theme", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await page.emulateMedia({ colorScheme: "light" });
	const theme = {
		id: "saved-test-theme",
		name: "Saved test theme",
		accent: "#1c6ca3",
		background: "#123456",
		glass: "#ddeeaa",
	};
	const appearance = {
		preset: "custom",
		accent: theme.accent,
		background: theme.background,
		glass: theme.glass,
		nativeGlass: true,
		activeThemeId: theme.id,
		savedThemes: [theme],
	};
	await seedPreferences(page, { preferences: { appearance } });
	await page.goto("/settings/app/display");
	const html = page.locator("html");
	const appearanceRadio = (name: string) =>
		page.getByRole("radio", { name, exact: true });
	await expect(appearanceRadio("Theme Studio palette")).toBeChecked();
	await expect(html).toHaveCSS("--primary", theme.accent);

	for (const [name, mode] of [
		["Light", "light"],
		["Dark", "dark"],
	] as const) {
		await appearanceRadio(name).check();
		await expect(html).toHaveCSS("color-scheme", mode);
		await expect
			.poll(() => storedPreferences(page))
			.toMatchObject({ appearanceMode: mode, appearance });
	}

	await appearanceRadio("System").check();
	await expect(html).toHaveCSS("color-scheme", "light");
	await page.emulateMedia({ colorScheme: "dark" });
	await expect(html).toHaveCSS("color-scheme", "dark");
	await expect
		.poll(() => storedPreferences(page))
		.toMatchObject({ appearanceMode: "system", appearance });
	await page.reload();
	await expect(appearanceRadio("System")).toBeChecked();
	await expect(html).toHaveCSS("color-scheme", "dark");

	await appearanceRadio("Theme Studio palette").check();
	await expect(html).toHaveCSS("--primary", theme.accent);
	await expect(
		page.getByRole("button", { name: theme.name }),
	).toHaveAttribute("aria-pressed", "true");
});

test("renames, copies, discards, and deletes a saved theme with a remaining palette", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	const theme = {
		id: "saved-ops-theme",
		name: "Ops theme",
		accent: "#1c6ca3",
		background: "#123456",
		glass: "#ddeeaa",
	};
	await seedPreferences(page, {
		preferences: {
			appearance: {
				preset: "custom",
				accent: theme.accent,
				background: theme.background,
				glass: theme.glass,
				nativeGlass: true,
				activeThemeId: theme.id,
				savedThemes: [theme],
			},
		},
	});
	await page.goto("/settings/app/display");
	const studio = page.locator('[data-slot="appearance"]');
	await studio
		.getByText("Theme name", { exact: true })
		.filter({ visible: true })
		.click();
	await studio.getByLabel("Theme name", { exact: true }).fill("Renamed ops");
	await studio
		.getByRole("button", { name: "Update and apply", exact: true })
		.click();
	await expect(
		studio.getByText("Theme applied.", { exact: true }),
	).toBeVisible();
	await expect(
		studio.getByRole("button", { name: "Renamed ops" }),
	).toHaveAttribute("aria-pressed", "true");

	await studio.getByLabel("Theme name", { exact: true }).fill("Copied ops");
	await studio
		.getByRole("button", { name: "Save and apply a copy", exact: true })
		.click();
	await expect(
		studio.getByRole("button", { name: "Copied ops" }),
	).toHaveAttribute("aria-pressed", "true");
	await expect(
		studio.getByRole("button", { name: "Renamed ops" }),
	).toBeVisible();

	await studio.getByText("Customize colours", { exact: true }).click();
	await studio.getByLabel("Accent", { exact: true }).fill("#445566");
	await studio
		.getByRole("button", { name: "Discard changes", exact: true })
		.click();
	await expect(page.locator("html")).toHaveCSS("--primary", theme.accent);

	await studio.getByRole("button", { name: "Copied ops" }).click();
	await studio.getByRole("button", { name: "Delete", exact: true }).click();
	await studio
		.getByRole("button", { name: "Confirm delete", exact: true })
		.click();
	await expect(
		studio.getByRole("button", { name: "Copied ops" }),
	).toHaveCount(0);
	await expect
		.poll(() => storedPreferences(page))
		.toMatchObject({
			appearance: {
				activeThemeId: null,
				savedThemes: [{ name: "Renamed ops" }],
			},
		});
});
test("edits background and glass in the draft without changing the applied theme", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	const theme = {
		id: "saved-colour-theme",
		name: "Colour theme",
		accent: "#1c6ca3",
		background: "#123456",
		glass: "#ddeeaa",
	};
	const appearance = {
		preset: "custom",
		accent: theme.accent,
		background: theme.background,
		glass: theme.glass,
		nativeGlass: true,
		activeThemeId: theme.id,
		savedThemes: [theme],
	};
	await seedPreferences(page, {
		preferences: { appearance, appearanceMode: "palette" },
	});
	await page.goto("/settings/app/display");
	const studio = page.locator('[data-slot="appearance"]');
	const html = page.locator("html");
	await expect(html).toHaveCSS("--background", theme.background);
	await expect(html).toHaveCSS("--glass", theme.glass);
	await studio.getByText("Customize colours", { exact: true }).click();
	await studio.getByLabel("Background", { exact: true }).fill("#204060");
	await studio.getByLabel("Glass", { exact: true }).fill("#abcdef");
	await expect(studio.locator(".preview")).toHaveCSS(
		"--background",
		"#204060",
	);
	await expect(studio.locator(".preview")).toHaveCSS("--glass", "#abcdef");
	await expect(html).toHaveCSS("--background", theme.background);
	await expect(html).toHaveCSS("--glass", theme.glass);
	await expect
		.poll(() => storedPreferences(page))
		.toMatchObject({ appearance });
	await studio
		.getByRole("button", { name: "Apply theme", exact: true })
		.click();
	await expect(
		studio.getByText("Theme applied.", { exact: true }),
	).toBeVisible();
	await expect(html).toHaveCSS("--background", "#204060");
	await expect(html).toHaveCSS("--glass", "#abcdef");
	await expect
		.poll(() => storedPreferences(page))
		.toMatchObject({
			appearance: {
				background: "#204060",
				glass: "#abcdef",
				accent: theme.accent,
				savedThemes: [theme],
			},
		});
});
