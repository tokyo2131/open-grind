import { expect, test } from "@playwright/test";

import {
	emitMessageSent,
	installEventInjection,
	installTauriShim,
} from "./support/app";
import { serveImages } from "./support/media";

const CONVERSATION_ID = "100002:123456000";
const OLD_LINK = "https://picsum.photos/seed/opengrind-demo/600/800";
const FRESH_LINK = "https://nightgilt-photo.test/fresh?signature=fixture-fresh";

function imageMessage({
	id,
	url,
	timestamp,
}: {
	id: string;
	url: string;
	timestamp: number;
}) {
	return {
		type: "Image",
		body: {
			mediaId: timestamp,
			width: 600,
			height: 800,
			url,
			imageHash: "a".repeat(40),
			takenOnGrindr: false,
			createdAt: timestamp,
		},
		messageId: id,
		conversationId: CONVERSATION_ID,
		senderId: 100002,
		timestamp,
		unsent: false,
		reactions: [],
		replyToMessage: null,
	};
}

test("a refused chat photo settles as unavailable and a valid photo still opens", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await installEventInjection(page);
	await page.route(OLD_LINK, (route) => route.fulfill({ status: 403 }));
	await serveImages(page, FRESH_LINK);
	await page.addInitScript((oldLink) => {
		const host = window as unknown as {
			__oldPhotoProbes: number;
			__TAURI_INTERNALS__: {
				invoke: (
					cmd: string,
					args?: unknown,
					opts?: unknown,
				) => Promise<unknown>;
			};
		};
		host.__oldPhotoProbes = 0;
		const passThrough = host.__TAURI_INTERNALS__.invoke;
		host.__TAURI_INTERNALS__.invoke = (cmd, args, opts) => {
			if (
				cmd !== "media_failure" ||
				(args as { src?: string })?.src !== oldLink
			)
				return passThrough(cmd, args, opts);
			host.__oldPhotoProbes += 1;
			return Promise.resolve({
				kind: "status",
				status: 403,
				phase: null,
				host: "picsum.photos",
				signatureExpired: true,
			});
		};
	}, OLD_LINK);
	await page.goto(`/chat/${CONVERSATION_ID}`);
	// Use the photo seeded in the demo transcript, so a history refresh
	// cannot remove the test message while its media status is settling.
	const expired = page.locator('[data-message-id="2:demo-100002-2"]');
	await expect(expired.locator('[data-slot="broken-media"]')).toBeVisible();
	await expect(expired.locator("a[href]")).toHaveCount(0);
	expect(
		await page.evaluate(
			() =>
				(window as unknown as { __oldPhotoProbes: number })
					.__oldPhotoProbes,
		),
	).toBe(1);

	await emitMessageSent(
		page,
		imageMessage({
			id: "available-fixture",
			url: FRESH_LINK,
			timestamp: Date.now(),
		}),
	);
	const available = page.locator('[data-message-id="available-fixture"]');
	const opener = available.getByRole("link", { name: "Photo", exact: true });
	await expect(opener.locator("img")).toHaveJSProperty("naturalWidth", 600);
	await opener.click();
	await expect(page.locator(".pswp")).toBeVisible();
	await expect(
		page.locator(".pswp__img:not(.pswp__img--placeholder)").first(),
	).toBeVisible();
});
