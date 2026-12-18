import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { openAlbums, SHARED_ALBUM, SHARED_ALBUM_ID } from "./support/albums";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { serveDemoImages } from "./support/media";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 360, height: 640 } });

test("a delayed Shared With list cannot reopen after an account reset", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await serveDemoImages(page.context());
	await page.addInitScript((albumId) => {
		Object.assign(window, {
			__TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
			__demoFault: ({
				path,
				method,
			}: {
				path: string;
				method: string;
			}) => {
				if (path !== `/v1/albums/${albumId}/shares` || method !== "GET")
					return;
				return new Promise((resolve) => {
					Object.assign(window, {
						__finishRecipientLoad: () =>
							resolve({
								status: 200,
								body: { profileIds: [100001] },
							}),
					});
				});
			},
		});
	}, SHARED_ALBUM_ID);
	await routeDemoThroughFaultHook(page);
	await openAlbums(page, { platform: "ios" });
	await page.locator(SHARED_ALBUM).click();
	await page.getByRole("button", { name: /^Shared with/ }).click();
	const dialog = page.getByRole("dialog", { name: /^Shared with/i });
	await expect(dialog).toBeVisible();
	const completion = "__finishRecipientLoad";
	await page.waitForFunction((key) => Reflect.has(window, key), completion);

	await page.evaluate(async () => {
		const module = "/src/lib/api/account-caches.ts";
		const { clearAccountCaches } = await import(module);
		clearAccountCaches();
	});
	await expect(dialog).toBeHidden();

	const resolved = await page.evaluate(
		async ({ key, albumId }) => {
			const finish = Reflect.get(window, key) as () => void;
			finish();
			await new Promise(requestAnimationFrame);
			const module = "/src/lib/chat/album-shares.svelte.ts";
			const { albumShares } = await import(module);
			return albumShares.isResolved(albumId) as boolean;
		},
		{ key: completion, albumId: SHARED_ALBUM_ID },
	);
	expect(resolved).toBe(false);
	await expect(page.getByRole("checkbox")).toHaveCount(0);
});
