import { expect, test } from "@playwright/test";

import {
	DEMO_CONVERSATION,
	DEMO_CONVERSATION_ID,
	emitMessageSent,
} from "./support/app";
import { openConversation, openInbox } from "./support/chat-stack";

const TILE_URL = "https://tile.openstreetmap.org/**";
const PREVIEW = '[data-testid="location-map-preview"]';

test("received locations contact OpenStreetMap only for the preview the reader opens", async ({
	page,
}) => {
	const tileRequests: string[] = [];
	await page.route(TILE_URL, async (route) => {
		tileRequests.push(route.request().url());
		await route.fulfill({
			contentType: "image/svg+xml",
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#ccc"/></svg>',
		});
	});
	await openInbox(page, { platform: "ios", injectEvents: true });
	await openConversation(page, { href: DEMO_CONVERSATION });

	const timestamp = Date.now() + 30_000;
	for (const [index, body] of [
		{ lat: 51.507456, lon: -0.127812 },
		{ lat: 53.48095, lon: -2.23743 },
	].entries()) {
		await emitMessageSent(page, {
			type: "Location",
			body,
			messageId: `location-privacy-${index}`,
			conversationId: DEMO_CONVERSATION_ID,
			senderId: 100001,
			timestamp: timestamp + index,
			unsent: false,
			reactions: [],
			replyToMessage: null,
		});
	}

	const first = page
		.locator('[data-slot="message"]')
		.filter({
			has: page.getByRole("link", {
				name: "Location 51.50746, -0.12781 Open map",
				exact: true,
			}),
		});
	const second = page
		.locator('[data-slot="message"]')
		.filter({
			has: page.getByRole("link", {
				name: "Location 53.48095, -2.23743 Open map",
				exact: true,
			}),
		});
	const preview = first.getByRole("button", {
		name: "Preview with OpenStreetMap",
		exact: true,
	});
	await expect(preview).toBeVisible();
	await expect(preview).toHaveAccessibleDescription(
		"Loading a preview shares this map area and your connection details with OpenStreetMap.",
	);
	await expect(
		second.getByRole("button", { name: "Preview with OpenStreetMap" }),
	).toHaveAttribute("aria-expanded", "false");
	await expect(page.locator(PREVIEW)).toHaveCount(0);
	expect(tileRequests).toEqual([]);

	await preview.press("Enter");
	const map = first.locator(PREVIEW);
	await expect(map).toBeVisible();
	await expect
		.poll(async () =>
			map
				.locator("img")
				.evaluateAll(
					(images) =>
						images.filter(
							(image) =>
								image instanceof HTMLImageElement &&
								image.complete &&
								image.naturalWidth === 256,
						).length,
				),
		)
		.toBe(4);
	expect(tileRequests).toHaveLength(4);
	expect(
		tileRequests.every((url) =>
			/^https:\/\/tile\.openstreetmap\.org\/15\/\d+\/\d+\.png$/.test(url),
		),
	).toBe(true);
	await expect(second.locator(PREVIEW)).toHaveCount(0);
	await expect(
		first.getByRole("link", {
			name: "OpenStreetMap contributors",
			exact: true,
		}),
	).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
	await expect(
		first.getByRole("link", {
			name: "Location 51.50746, -0.12781 Open map",
			exact: true,
		}),
	).toHaveAttribute(
		"href",
		"https://maps.apple.com/?ll=51.507456,-0.127812&q=51.507456,-0.127812",
	);
	const hide = first.getByRole("button", {
		name: "Hide map preview",
		exact: true,
	});
	await expect(hide).toBeFocused();
	await hide.press("Enter");
	await expect(first.locator(PREVIEW)).toHaveCount(0);
	await expect(preview).toBeFocused();
});
