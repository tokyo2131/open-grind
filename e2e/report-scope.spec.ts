import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim } from "./support/app";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { DRAWER } from "./support/drawer";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 390, height: 844 } });

test("a dismissed report cannot confirm or take focus inside a reopened report", async ({
	page,
}) => {
	await page.route("https://**/*", (route) => route.abort());
	await installTauriShim(page, { platform: "ios" });
	await routeDemoThroughFaultHook(page);
	await page.addInitScript(() => {
		const fixture = {
			requests: 0,
			finish: undefined as (() => void) | undefined,
			released: false,
		};
		Object.assign(window, {
			__reportScopeFixture: fixture,
			__demoFault: ({
				path,
				method,
			}: {
				path: string;
				method: string;
			}) => {
				if (
					method !== "POST" ||
					!/^\/v[\d.]+\/flags\/100001$/.test(path)
				)
					return;
				fixture.requests++;
				return new Promise((resolve) => {
					fixture.finish = () => {
						resolve({ status: 200, body: {} });
						fixture.released = true;
					};
				});
			},
		});
	});

	await page.goto("/profile/100001");
	const trigger = page.getByRole("button", { name: "Profile menu" });
	const openReport = async () => {
		await trigger.click();
		await page.getByRole("menuitem", { name: "Report user" }).click();
		const sheet = page.locator(DRAWER);
		await expect(
			sheet.getByRole("heading", { name: "Report User" }),
		).toBeVisible();
		return sheet;
	};
	const original = await openReport();
	await original.getByRole("radio", { name: "Spam" }).click();
	await original.getByRole("button", { name: "Submit report" }).click();
	await page.waitForFunction(
		() => !!Reflect.get(window, "__reportScopeFixture").finish,
	);
	await page.keyboard.press("Escape");
	await expect(original).toBeHidden();
	await expect(trigger).toBeFocused();

	const reopened = await openReport();
	await expect(
		reopened.getByRole("button", { name: "Submit report" }),
	).toBeDisabled();
	await page.evaluate(() =>
		Reflect.get(window, "__reportScopeFixture").finish(),
	);
	const reason = reopened.getByRole("radio", { name: "Spam" });
	await expect(reason).toBeEnabled();
	await reason.focus();
	await expect(
		reopened.getByRole("heading", { name: "Report User" }),
	).toBeVisible();
	await expect(reopened.getByRole("button", { name: "Done" })).toHaveCount(0);
	await expect(reason).toBeFocused();
	expect(
		await page.evaluate(
			() => Reflect.get(window, "__reportScopeFixture").requests,
		),
	).toBe(1);
});
