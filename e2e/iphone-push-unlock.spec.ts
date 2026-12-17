import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { seedPreferences } from "./support/app-data";

test("a cold-launch push tap opens its chat only after the iPhone unlocks", async ({
	page,
}) => {
	await page.route("https://**/*", (route) => route.abort());
	await installTauriShim(page, {
		platform: "ios",
		commands: {
			push_ios_delivery: "direct",
			app_lock_status: {
				enabled: true,
				biometrics: false,
				biometricsAvailable: false,
			},
			app_lock_verify: null,
		},
	});
	await seedPreferences(page, { preferences: { onboardingComplete: true } });
	await page.addInitScript(() => {
		Object.defineProperty(window, "isTauri", {
			configurable: true,
			value: true,
		});
		const bridge = Reflect.get(window, "__TAURI_INTERNALS__") as {
			invoke: (name: string, args?: unknown) => Promise<unknown>;
		};
		const fallback = bridge.invoke;
		let watched = false;
		let taken = 0;
		Object.assign(window, {
			__pushFixtureProgress: () => ({ watched, taken }),
		});
		bridge.invoke = (name, args) => {
			if (name === "push_watch") watched = true;
			if (name === "push_take_deeplink") {
				taken++;
				return Promise.resolve(
					taken === 1
						? "grindr://conversation?id=100333:123456000"
						: null,
				);
			}
			return fallback(name, args);
		};
	});
	await page.goto("/");
	const lock = page.getByRole("dialog", { name: "Enter your PIN" });
	await expect(lock).toBeVisible();
	const progress = () =>
		page.evaluate(() => {
			const read = Reflect.get(window, "__pushFixtureProgress") as () => {
				watched: boolean;
				taken: number;
			};
			return read();
		});
	await expect.poll(async () => (await progress()).watched).toBe(true);
	expect((await progress()).taken).toBe(0);
	await expect(page).toHaveURL(/\/$/);

	for (const digit of ["1", "2", "3", "4"]) {
		await lock.press(digit);
	}
	await expect(lock).toBeHidden();
	await expect(page).toHaveURL(/\/chat\/100333%3A123456000$/);
	expect((await progress()).taken).toBe(1);
});
