import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim } from "./support/app";
import { answerDemoRequests } from "./support/demo-faults";
import { AVATAR_HOST, CHAT_MEDIA_HOST, serveImages } from "./support/media";

test.use({ baseURL: DEV_SERVER_URL });

test("reopening a private album after access ends does not show its old viewer", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.route("https://**/*", (route) => route.abort());
	await serveImages(page, AVATAR_HOST);
	await serveImages(page, CHAT_MEDIA_HOST);
	await installTauriShim(page, { platform: "ios" });
	const expiredFullSize = "https://album-fixture.invalid/full.jpg";
	let expiredRequests = 0;
	await page.route(expiredFullSize, (route) => {
		expiredRequests++;
		return route.abort();
	});
	const changed = await answerDemoRequests(page, {
		pathPrefix: "/v2/albums/5001",
		status: 200,
		body: {
			albumId: 5001,
			albumName: null,
			hasUnseenContent: false,
			profileId: 100001,
			albumViewable: false,
			sharedCount: 0,
			createdAt: "2026-12-01T12:00:00",
			updatedAt: "2026-12-01T12:00:00",
			content: [
				{
					contentId: 500101,
					contentType: "image/jpeg",
					coverUrl: null,
					statusId: 1,
					thumbUrl: expiredFullSize,
					url: expiredFullSize,
					processing: false,
					rejectionId: null,
				},
			],
		},
	});

	await page.goto("/chat/100001:123456000");
	const opener = page
		.getByRole("button", { name: "Open album", exact: true })
		.first();
	await opener.click();
	const viewer = page
		.getByRole("dialog")
		.filter({
			has: page.getByRole("textbox", { name: "Reply to album item" }),
		});
	await expect(viewer).toBeVisible();
	await expect(
		viewer.locator(".pswp__img:not(.pswp__img--placeholder)").first(),
	).toHaveJSProperty("naturalWidth", 600);
	await viewer.getByRole("button", { name: "Close", exact: true }).click();
	await expect(viewer).toHaveCount(0);

	await changed.start();
	await opener.click();
	await expect.poll(changed.hits).toBe(1);
	await expect(
		page.getByText("Couldn’t load album", { exact: true }),
	).toBeVisible();
	await expect(page.locator(".pswp")).toHaveCount(0);
	await expect(
		page.getByRole("textbox", { name: "Reply to album item" }),
	).toHaveCount(0);
	expect(expiredRequests).toBe(0);
});
