import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { serveDemoImages } from "./support/media";

const layouts = [
	{ platform: "android", viewport: { width: 390, height: 800 } },
	{ platform: "windows", viewport: { width: 1100, height: 850 } },
] as const;

for (const { platform, viewport } of layouts) {
	test(`searches the loaded Inbox on ${platform}`, async ({ page }) => {
		await page.setViewportSize(viewport);
		await page.context().route("https://**/*", (route) => route.abort());
		await serveDemoImages(page.context());
		await installTauriShim(page, { platform });
		await page.goto("/chat");
		const list = page.locator('[data-slot="conversations-scroller"]');
		const search = page.getByRole("searchbox", {
			name: "Search conversations",
		});
		const inbox = list.getByRole("grid", { name: "Inbox" });
		const henry = inbox.getByRole("link", { name: /^Henry Ut aliquip/ });
		const theo = inbox.getByRole("link", { name: /theo.*Great video!/i });
		await expect(search).toBeVisible();
		await expect(henry).toBeVisible();
		await expect(theo).toBeVisible();
		await search.click();
		await expect(search).toBeFocused();
		await search.fill("Henry");
		await expect(henry).toBeVisible();
		await expect(theo).toHaveCount(0);
		await search.fill("");
		await expect(theo).toBeVisible();
	});
}
