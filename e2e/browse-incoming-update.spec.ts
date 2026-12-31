import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { GRID_SCROLLER, installTauriShim, openGrid } from "./support/app";
import { answerDemoRequests } from "./support/demo-faults";

test.use({ baseURL: DEV_SERVER_URL });

const updated = {
	items: Array.from({ length: 60 }, (_, index) => ({
		type: "full_profile_v1",
		data: {
			profileId: 300_001 + index,
			displayName: index === 0 ? "Incoming update" : `Update ${index}`,
		},
	})),
	nextPage: null,
	shuffled: false,
	hiddenProfiles: null,
	hiddenProfileInfo: null,
};

test("Browse keeps its scroll position when a grid update arrives", async ({
	page,
}) => {
	test.setTimeout(90_000);
	await installTauriShim(page, { platform: "ios", demoImages: false });
	const answer = await answerDemoRequests(page, {
		pathPrefix: "/v4/cascade",
		status: 200,
		body: updated,
	});

	await openGrid(page);
	const scroller = page.locator(GRID_SCROLLER);
	await scroller.evaluate((node) => {
		node.scrollTop = 640;
	});
	await expect
		.poll(() => scroller.evaluate((node) => node.scrollTop))
		.toBeGreaterThan(600);
	const before = await scroller.evaluate((node) => node.scrollTop);

	await answer.start();
	const refreshed = await page.evaluate(async () => {
		const refresh = (
			window as Window & {
				__nightgiltBrowseRefresh?: () => Promise<void>;
			}
		).__nightgiltBrowseRefresh;
		if (!refresh) return false;
		await refresh();
		return true;
	});
	expect(refreshed).toBe(true);
	expect(await answer.hits()).toBeGreaterThan(0);
	const after = await scroller.evaluate((node) => node.scrollTop);
	expect(Math.abs(after - before)).toBeLessThanOrEqual(1);
	await scroller.evaluate((node) => {
		node.scrollTop = 0;
	});
	await expect(
		page.locator(`${GRID_SCROLLER} a[href="/profile/300001"]`),
	).toBeVisible();
});
