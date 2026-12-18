import { expect, test } from "@playwright/test";

import {
	DEMO_CONVERSATION,
	DEMO_CONVERSATION_ID,
	emitMessageSent,
	installEventInjection,
	installTauriShim,
	MESSAGE_ROW,
} from "./support/app";

test.use({ isMobile: true, viewport: { width: 360, height: 760 } });

test("another finger cancels swipe-to-reply without breaking the next swipe", async ({
	page,
}) => {
	test.setTimeout(90_000);
	await installTauriShim(page, { platform: "ios" });
	await installEventInjection(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(DEMO_CONVERSATION);
	const compose = page.locator('[data-slot="message-composer"] textarea');
	await expect(compose).toBeVisible({ timeout: 60_000 });
	const text = "Only the deliberate swipe should quote this message.";
	await emitMessageSent(page, {
		type: "Text",
		body: { text },
		messageId: "single-finger-reply-fixture",
		conversationId: DEMO_CONVERSATION_ID,
		senderId: 100001,
		timestamp: Date.now(),
		unsent: false,
		reactions: [],
		replyToMessage: null,
	});
	const bubble = page.locator(MESSAGE_ROW).getByText(text, { exact: true });
	await expect(bubble).toBeVisible();
	const swipe = (withSecondFinger: boolean) =>
		bubble.evaluate((node, interrupt) => {
			const touch = (type: string, id: number, x: number) =>
				node.dispatchEvent(
					new PointerEvent(type, {
						bubbles: true,
						pointerType: "touch",
						pointerId: id,
						isPrimary: id === 1,
						clientX: x,
						clientY: 50,
					}),
				);
			touch("pointerdown", 1, 30);
			touch("pointermove", 1, 115);
			if (interrupt) {
				touch("pointerdown", 2, 85);
				touch("pointerup", 2, 85);
			}
			touch("pointerup", 1, 115);
		}, withSecondFinger);
	const cancel = page.getByRole("button", { name: "Cancel reply" });
	await swipe(true);
	await expect(cancel).toHaveCount(0);
	await swipe(false);
	await expect(cancel).toBeVisible();
	await expect(
		cancel.locator("..").getByText(text, { exact: true }),
	).toBeVisible();
});
