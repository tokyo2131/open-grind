import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim } from "./support/app";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { serveDemoImages } from "./support/media";
import { goToRightNow, RIGHT_NOW_FEED_TIMEOUT } from "./support/right-now";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 390, height: 844 } });

test("Right Now reveals the full photo only on request and reblurs on close", async ({
	page,
}) => {
	test.setTimeout(120_000);
	const thumb = "https://picsum.photos/seed/blur-preview/480/480";
	const full = "https://picsum.photos/seed/blur-original/1024/1024";
	const fullRequests: string[] = [];
	page.on("request", (request) => {
		if (request.url() === full) fullRequests.push(request.url());
	});
	await installTauriShim(page, { platform: "ios" });
	await serveDemoImages(page.context());
	await page.addInitScript(
		({ thumb, full }) => {
			Object.assign(window, {
				__demoFault: ({ path }: { path: string }) => {
					if (!/^\/v[456]\/rightnow\/feed(?:\?|$)/.test(path)) return;
					return {
						status: 200,
						body: {
							viewerCount: 0,
							items: [
								{
									type: "right_now_post_v3",
									data: {
										id: 120025,
										profileId: 120025,
										displayName: "Synthetic photo",
										text: "Photo reveal fixture",
										media: [
											{
												type: "image_v1",
												data: {
													mediaId: 1,
													thumbnailUrl: thumb,
													fullImageUrl: full,
													isNsfw: true,
													shouldBlur: true,
												},
											},
										],
										hosting: false,
										posted: Date.now() - 1000,
										expiration: Date.now() + 60_000,
										recentlyChatted: false,
										favorite: false,
									},
								},
							],
						},
					};
				},
			});
		},
		{ thumb, full },
	);
	await routeDemoThroughFaultHook(page);
	await goToRightNow(page);

	const frame = page.locator('[data-slot="right-now-post-photo"]');
	const preview = frame.getByRole("img", { name: "Post photo" });
	await expect(preview).toHaveAttribute("src", thumb, {
		timeout: RIGHT_NOW_FEED_TIMEOUT,
	});
	await expect(preview).toHaveCSS("filter", /blur\(/);
	expect(fullRequests).toEqual([]);

	const reveal = frame.getByRole("button", { name: "Open photo" });
	await reveal.tap();
	const viewer = page.getByRole("dialog", { name: "Post photo" });
	const image = viewer.getByRole("img", { name: "Post photo" });
	await expect(image).toHaveAttribute("src", full);
	await expect(image).toHaveCSS("filter", "none");
	await expect
		.poll(() =>
			image.evaluate((element: HTMLImageElement) => element.naturalWidth),
		)
		.toBeGreaterThan(0);
	expect(fullRequests).toHaveLength(1);

	await viewer.getByRole("button", { name: "Close" }).tap();
	await expect(viewer).toHaveCount(0);
	await expect(preview).toHaveCSS("filter", /blur\(/);
	await expect(reveal).toBeFocused();
});
