import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { DEMO_CONVERSATION, installTauriShim } from "./support/app";
import { routeDemoThroughFaultHook } from "./support/demo-faults";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 390, height: 740 } });

test("an uncertain send keeps the text recoverable without sending it again", async ({
	page,
}) => {
	await page.route("https://**/*", (route) => route.abort());
	await installTauriShim(page, { platform: "ios" });
	await routeDemoThroughFaultHook(page);
	await page.addInitScript(() => {
		let attempts = 0;
		Object.assign(window, {
			__sendAttempts: () => attempts,
			__demoFault: ({
				path,
				method,
			}: {
				path: string;
				method: string;
			}) => {
				if (method !== "POST" || path !== "/v4/chat/message/send")
					return undefined;
				attempts++;
				return {
					status: 503,
					body: { message: "Synthetic connection failure" },
				};
			},
		});
	});

	await page.goto(DEMO_CONVERSATION);
	const draft = page.locator('[data-slot="message-composer"] textarea');
	await draft.fill("A fictional message");
	await page
		.getByRole("button", { name: "Send message", exact: true })
		.click();
	const failed = page
		.locator('[data-slot="message"]')
		.filter({ hasText: "A fictional message" })
		.locator("..");
	await expect(
		failed.getByText("Delivery not confirmed", { exact: true }),
	).toBeVisible();
	await expect(
		failed.getByText("Record or attach it again to retry.", {
			exact: true,
		}),
	).toHaveCount(0);
	await failed.getByRole("button", { name: "Edit failed message" }).click();

	await expect(draft).toHaveValue("A fictional message");
	await expect(
		failed.getByText(/sending again can duplicate it/),
	).toBeVisible();
	expect(
		await page.evaluate(() =>
			(
				window as unknown as { __sendAttempts: () => number }
			).__sendAttempts(),
		),
	).toBe(1);
});
