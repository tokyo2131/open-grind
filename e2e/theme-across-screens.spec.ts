import { expect, type Page, test } from "@playwright/test";

import { DEMO_CONVERSATION, installTauriShim, openGrid } from "./support/app";
import { seedPreferences } from "./support/app-data";

const theme = {
	id: "across-screens",
	name: "Across screens",
	accent: "#1c6ca3",
	background: "#123456",
	glass: "#ddeeaa",
};

async function openThemed(page: Page, path: string) {
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			onboardingComplete: true,
			appearanceMode: "palette",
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
	await page.goto(path);
}

async function expectPalette(page: Page) {
	const html = page.locator("html");
	await expect(html).toHaveCSS("--background", theme.background);
	await expect(html).toHaveCSS("--primary", theme.accent);
	await expect(html).toHaveCSS("--glass", theme.glass);
}

test("the saved palette paints Browse, settings, Inbox, and a conversation", async ({
	page,
}) => {
	await openThemed(page, "/");
	await openGrid(page);
	await expectPalette(page);
	await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();

	await page.goto("/settings/app");
	await expectPalette(page);

	await page.goto("/chat");
	await expectPalette(page);

	await page.goto(DEMO_CONVERSATION);
	await expect(page.locator('[role="article"]').first()).toBeVisible();
	await expectPalette(page);
	const bubble = await page.evaluate(() =>
		getComputedStyle(document.documentElement).getPropertyValue(
			"--message-bubble-out",
		),
	);
	expect(bubble.trim().length).toBeGreaterThan(0);
});

test("turning blur off hides the progressive blur layers", async ({ page }) => {
	await installTauriShim(page, { platform: "macos" });
	await page.goto("/");
	await openGrid(page);
	const layer = page.locator(".pblur-layer").first();
	await expect(layer).toBeAttached();
	await page.evaluate(() =>
		document.documentElement.setAttribute("data-backdrop-blur", "off"),
	);
	await expect(layer).toHaveCSS("display", "none");
});
