import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim } from "./support/app";
import { recordDemoRequests } from "./support/demo-faults";
import { DRAWER } from "./support/drawer";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 360, height: 700 } });

test("a compact Inbox filter drawer closes without applying after account ownership changes", async ({
	page,
}) => {
	await page.route("https://**/*", (route) => route.abort());
	await installTauriShim(page, { platform: "ios" });
	await page.addInitScript(() => {
		Object.assign(window, {
			__TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
		});
	});
	const requests = await recordDemoRequests(page);
	await page.goto("/chat");
	const distance = page.getByRole("button", {
		name: "Distance",
		exact: true,
	});
	await expect(distance).not.toHaveAttribute("data-active", "true");
	await distance.click();
	const drawer = page.locator(DRAWER);
	await expect(
		drawer.getByRole("heading", { name: "Distance", exact: true }),
	).toBeVisible();
	const slider = drawer.getByRole("slider", { name: "Maximum Distance" });
	await slider.press("ArrowRight");
	await expect(
		drawer.getByRole("switch", { name: "Filter by Distance" }),
	).toBeChecked();
	// Simulate the app's own account cache invalidation in the local mock browser.
	await page.evaluate(async () => {
		const modulePath = "/src/lib/api/account-caches.ts";
		const cache = (await import(modulePath)) as {
			clearAccountCaches(): void;
		};
		cache.clearAccountCaches();
	});
	await expect(drawer).toBeHidden();
	await expect(distance).not.toHaveAttribute("data-active", "true");
	expect(
		(await requests()).filter(
			({ path, body }) =>
				path.startsWith("/v4/inbox?") && body !== undefined,
		),
	).toEqual([]);
});
