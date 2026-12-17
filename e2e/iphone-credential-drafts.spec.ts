import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { DEMO_GEOHASH, installTauriShim } from "./support/app";
import { seedPreferences } from "./support/app-data";
import { routeDemoThroughFaultHook } from "./support/demo-faults";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 360, height: 640 } });

const fields = {
	email: [
		["New email", "synthetic@example.test"],
		["Password", "synthetic old"],
	],
	password: [
		["Current password", "synthetic old"],
		["New password", "synthetic new"],
		["Confirm new password", "synthetic new"],
	],
} as const;

for (const kind of ["email", "password"] as const) {
	test(`leaving the app clears the ${kind} draft and suppresses its old result`, async ({
		page,
	}) => {
		test.setTimeout(120_000);
		await installTauriShim(page, { platform: "ios" });
		await page.route("https://**", (route) => route.abort());
		await seedPreferences(page, {
			preferences: { geohash: DEMO_GEOHASH, onboardingComplete: true },
		});
		await page.addInitScript(
			(path) => {
				const trace = {
					count: 0,
					release: undefined as undefined | (() => void),
				};
				Object.assign(window, {
					__testCredentialTrace: trace,
					__demoFault: ({
						path: inbound,
						method,
					}: {
						path: string;
						method: string;
					}) => {
						if (inbound !== path || method !== "POST") return;
						trace.count++;
						return new Promise((resolve) => {
							trace.release = () =>
								resolve({ status: 200, body: {} });
						});
					},
				});
			},
			kind === "email" ? "/v3/users/email" : "/v3/users/update-password",
		);
		await routeDemoThroughFaultHook(page);
		await page.goto(`/settings/account/${kind}`);
		for (const [label, value] of fields[kind])
			await page.getByLabel(label, { exact: true }).fill(value);
		await page.getByRole("button", { name: "Save changes" }).click();
		await page.waitForFunction(
			() => Reflect.get(window, "__testCredentialTrace").count === 1,
		);
		await page.evaluate(() =>
			window.dispatchEvent(new PageTransitionEvent("pagehide")),
		);
		for (const [label] of fields[kind])
			await expect(page.getByLabel(label, { exact: true })).toHaveValue(
				"",
			);
		await page.evaluate(() => {
			window.dispatchEvent(new PageTransitionEvent("pageshow"));
			Reflect.get(window, "__testCredentialTrace").release();
		});
		await expect(
			page.getByLabel(fields[kind][0][0], { exact: true }),
		).toBeEnabled();
		await expect(
			page.getByRole("button", { name: "Save changes" }),
		).toHaveCount(0);
		await expect(
			page.getByText(
				kind === "email" ? "Email updated" : "Password updated",
				{ exact: true },
			),
		).toHaveCount(0);
	});
}
