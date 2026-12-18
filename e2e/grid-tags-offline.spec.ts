import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim, openGrid } from "./support/app";
import { seedPreferences, storedPreferences } from "./support/app-data";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { openAllFilters } from "./support/grid-filters";

test.use({ baseURL: DEV_SERVER_URL });

test("offline tag labels stay readable and retry keeps the applied keys", async ({
	page,
}) => {
	await page.route("https://**/*", (request) => request.abort());
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			gridSearchFilters: { tags: ["safer_sex"], tagsEnabled: true },
		},
	});
	await page.addInitScript(() => {
		let online = false;
		Object.assign(window, {
			__enableFixtureTags: () => (online = true),
			__demoFault: ({ path }: { path: string }) =>
				path === "/v1/tags" && !online
					? { status: 503, body: null }
					: undefined,
		});
	});
	await routeDemoThroughFaultHook(page);
	await openGrid(page);
	await openAllFilters(page);
	const field = page
		.locator('[data-slot="filter-field"]')
		.filter({ has: page.getByRole("checkbox", { name: "Tags" }) });
	await expect(field).toContainText("Safer sex");
	await expect(field).not.toContainText("safer_sex");
	await expect(page.getByText("Couldn’t load tags")).toBeVisible();
	await page.evaluate(() =>
		(Reflect.get(window, "__enableFixtureTags") as () => void)(),
	);
	await page.getByRole("button", { name: "Try again", exact: true }).click();
	await expect(
		page.getByRole("button", { name: "Coffee", exact: true }),
	).toBeVisible();
	await expect(page.getByRole("checkbox", { name: "Tags" })).toBeChecked();
	expect((await storedPreferences(page))?.gridSearchFilters).toMatchObject({
		tags: ["safer_sex"],
		tagsEnabled: true,
	});
});
