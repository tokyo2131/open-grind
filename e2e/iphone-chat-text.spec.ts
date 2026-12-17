import { expect, test } from "@playwright/test";

import {
	DEMO_CONVERSATION,
	DEMO_CONVERSATION_ID,
	emitMessageSent,
	installEventInjection,
	installTauriShim,
	MESSAGE_ROW,
} from "./support/app";

const COMPOSER = '[data-slot="message-composer"]';
const BODY = '[data-typography="body"]';
const SCROLLER = '[data-slot="messages-scroller"]';
const LONG_REPLY = `A longer reply worth reading with ${"unbroken".repeat(26)} at the end`;

test.use({ isMobile: true, viewport: { width: 320, height: 740 } });

test("iPhone reply and draft text remain readable at 200% text", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await installEventInjection(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(DEMO_CONVERSATION);
	const input = page.locator(`${COMPOSER} textarea`);
	await expect(input).toBeVisible({ timeout: 60_000 });
	await page.evaluate(() => {
		const root = document.documentElement;
		root.style.setProperty("text-size-adjust", "200%");
		root.style.setProperty("-webkit-text-size-adjust", "200%");
		root.dataset.systemTextScale = "2";
		root.dataset.textScaleTier = "accessibility";
	});

	const timestamp = Date.now();
	const messageId = `readable-${timestamp}`;
	await emitMessageSent(page, {
		type: "Text",
		body: { text: LONG_REPLY },
		messageId,
		conversationId: DEMO_CONVERSATION_ID,
		senderId: 100001,
		timestamp,
		unsent: false,
		reactions: [],
		replyToMessage: {
			type: "Text",
			body: {
				text: "An earlier message with enough words to span several lines.",
			},
			messageId: "2:demo-100001-2",
			senderId: 100001,
		},
	});
	const row = page.locator(MESSAGE_ROW).filter({ hasText: LONG_REPLY });
	const body = row.locator(BODY);
	await expect(body).toBeAttached();
	const quote = row.locator('[data-slot="message-quote-jump"]');
	await expect(quote).toBeAttached();
	const typography = (el: HTMLElement) => {
		const styles = getComputedStyle(el);
		return {
			font: parseFloat(styles.fontSize),
			line: parseFloat(styles.lineHeight),
		};
	};
	const bodyFont = await body.evaluate((node) =>
		parseFloat(getComputedStyle(node).fontSize),
	);
	const inputMetrics = await input.evaluate(typography);
	expect.soft(inputMetrics.font).toBeGreaterThanOrEqual(bodyFont - 0.5);
	expect
		.soft(inputMetrics.line / inputMetrics.font)
		.toBeGreaterThanOrEqual(1.33);
	expect
		.soft(
			await quote.evaluate((el) => {
				return (
					el.getBoundingClientRect().height /
					parseFloat(getComputedStyle(el).lineHeight)
				);
			}),
		)
		.toBeGreaterThanOrEqual(2);

	await row.click({ button: "right" });
	await page.getByRole("menuitem", { name: "Reply" }).click();
	const cancel = page.getByRole("button", { name: "Cancel reply" });
	await expect(cancel).toBeVisible();
	const preview = cancel.locator("..").getByText(LONG_REPLY, { exact: true });
	expect
		.soft(
			await preview.evaluate((el) => {
				return (
					el.getBoundingClientRect().height /
					parseFloat(getComputedStyle(el).lineHeight)
				);
			}),
		)
		.toBeGreaterThanOrEqual(2);

	const count = await page.locator(MESSAGE_ROW).count();
	await input.fill("One line of a draft.\nA second line that stays unsent.");
	await expect(
		page.locator(`${COMPOSER} button[type="submit"]`),
	).toBeInViewport();
	await expect(cancel).toBeInViewport();
	await expect(page.locator(MESSAGE_ROW)).toHaveCount(count);
	const horizontalOverflow = await page
		.locator(SCROLLER)
		.evaluate((node) => node.scrollWidth - node.clientWidth);
	expect(horizontalOverflow).toBeLessThanOrEqual(1);
});
