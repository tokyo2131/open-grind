import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import {
	DEMO_CONVERSATION,
	DEMO_CONVERSATION_ID,
	installTauriShim,
	MESSAGE_ROW,
} from "./support/app";
import { seedPreferences } from "./support/app-data";
import { routeDemoThroughFaultHook } from "./support/demo-faults";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 390, height: 780 } });

for (const { revealMessageRead, incognitoMode, expectReceipt } of [
	{ revealMessageRead: false, incognitoMode: false, expectReceipt: false },
	{ revealMessageRead: true, incognitoMode: true, expectReceipt: false },
	{ revealMessageRead: true, incognitoMode: false, expectReceipt: true },
]) {
	test(`iPhone receipt visibility with sharing ${revealMessageRead} and pause ${incognitoMode}`, async ({
		page,
	}) => {
		await page.route("https://**/*", (route) => route.abort());
		await installTauriShim(page, { platform: "ios" });
		await seedPreferences(page, {
			preferences: {
				onboardingComplete: true,
				revealMessageRead,
				incognitoMode,
			},
		});
		await routeDemoThroughFaultHook(page);
		await page.addInitScript((id) => {
			const paths: string[] = [];
			Object.assign(window, {
				__receiptPaths: paths,
				__demoFault: ({
					path,
					method,
				}: {
					path: string;
					method: string;
				}) => {
					if (
						method !== "POST" ||
						!path.startsWith(`/v4/chat/conversation/${id}/read/`)
					)
						return undefined;
					paths.push(path);
					return { status: 200, body: {} };
				},
			});
		}, DEMO_CONVERSATION_ID);

		await page.goto(DEMO_CONVERSATION);
		await expect(page.locator(MESSAGE_ROW).last()).toBeVisible();
		const requests = () =>
			page.evaluate(
				() =>
					(window as unknown as { __receiptPaths: string[] })
						.__receiptPaths,
			);
		if (expectReceipt) {
			await expect
				.poll(async () => (await requests()).length)
				.toBeGreaterThan(0);
		} else {
			// Let the existing per-message debounce and inbox open path both settle.
			await page.waitForTimeout(2_050);
			expect(await requests()).toEqual([]);
		}
	});
}
