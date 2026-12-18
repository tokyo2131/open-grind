import { expect, type Page, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { DEMO_GEOHASH, installTauriShim } from "./support/app";
import { seedPreferences, storedPreferences } from "./support/app-data";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { AVATAR_HOST, serveImages } from "./support/media";
import { activeProfilePane } from "./support/profile-pager";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 390, height: 844 } });

async function setup(page: Page, sharing = false) {
	await page.route("https://**/*", (route) => route.abort());
	await serveImages(page, AVATAR_HOST);
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			geohash: DEMO_GEOHASH,
			onboardingComplete: true,
			revealProfileViews: sharing,
			incognitoMode: false,
		},
	});
	await routeDemoThroughFaultHook(page);
	await page.addInitScript(() => {
		const fixture = window as unknown as {
			__holdPrivacyWrite: boolean;
			__privacyWriteHeld: boolean;
			__finishPrivacyWrite?: () => void;
			__outgoingViewPaths: string[];
			__cascadeRequests: number;
			__TAURI_INTERNALS__: {
				invoke: (
					cmd: string,
					args?: unknown,
					options?: unknown,
				) => Promise<unknown>;
			};
		};
		fixture.__outgoingViewPaths = [];
		fixture.__cascadeRequests = 0;
		Object.assign(window, {
			__demoFault: ({
				path,
				method,
			}: {
				path: string;
				method: string;
			}) => {
				if (path.startsWith("/v4/cascade?"))
					fixture.__cascadeRequests++;
				if (method !== "POST" || !path.startsWith("/v5/views/"))
					return undefined;
				fixture.__outgoingViewPaths.push(path);
				return { status: 200, body: {} };
			},
		});
		const native = fixture.__TAURI_INTERNALS__;
		const invoke = native.invoke;
		native.invoke = (cmd, args, options) => {
			if (!fixture.__holdPrivacyWrite || cmd !== "write_app_data")
				return invoke(cmd, args, options);
			fixture.__privacyWriteHeld = true;
			return new Promise((resolve) => {
				fixture.__finishPrivacyWrite = () => {
					fixture.__holdPrivacyWrite = false;
					resolve(invoke(cmd, args, options));
				};
			});
		};
	});
}

function viewPaths(page: Page) {
	return page.evaluate(
		() =>
			(window as unknown as { __outgoingViewPaths: string[] })
				.__outgoingViewPaths,
	);
}

test("profile view sharing is off by default and sends only after opting in", async ({
	page,
}) => {
	await setup(page);
	await page.goto("/profile/100001");
	await expect(
		activeProfilePane(page).locator('[data-slot="profile-status-row"]'),
	).toBeVisible();
	expect(await viewPaths(page)).toEqual([]);

	await page.goto("/settings/app/privacy");
	const sharing = page.getByRole("switch", { name: /^Reveal profile views/ });
	await sharing.click();
	await expect
		.poll(async () => (await storedPreferences(page))?.revealProfileViews)
		.toBe(true);

	await page.goto("/profile/100001");
	await expect.poll(() => viewPaths(page)).toEqual(["/v5/views/100001"]);
});

test("pausing activity stops outgoing profile views even while the settings write is held", async ({
	page,
}) => {
	await setup(page, true);
	await page.goto("/settings/app/privacy");
	const pause = page.getByRole("switch", { name: /^Pause activity sharing/ });
	await expect(pause).toBeEnabled();
	await page.evaluate(() =>
		Object.assign(window, { __holdPrivacyWrite: true }),
	);
	await pause.click();
	await expect(pause).toBeChecked();
	await page.waitForFunction(
		() =>
			(window as unknown as { __privacyWriteHeld?: boolean })
				.__privacyWriteHeld,
	);
	expect((await storedPreferences(page))?.incognitoMode).toBe(false);

	await page
		.getByRole("navigation", { name: "Main" })
		.getByRole("link", { name: "Browse" })
		.click();
	const tile = page
		.getByRole("grid", { name: "Browse" })
		.locator('a[href^="/profile/"]:not([href="/profile/123456000"])')
		.first();
	const href = await tile.getAttribute("href");
	expect(href).toMatch(/^\/profile\/\d+$/);
	await tile.click();
	await expect.poll(() => new URL(page.url()).pathname).toBe(href);
	await expect(
		activeProfilePane(page).locator('[data-slot="profile-status-row"]'),
	).toBeVisible();
	expect(await viewPaths(page)).toEqual([]);

	await page.evaluate(() =>
		(
			window as unknown as { __finishPrivacyWrite: () => void }
		).__finishPrivacyWrite(),
	);
	await expect
		.poll(async () => (await storedPreferences(page))?.incognitoMode)
		.toBe(true);
	expect(await viewPaths(page)).toEqual([]);
});

test("an interrupted activity pause still blocks views after replacing the document", async ({
	page,
}) => {
	await setup(page, true);
	await page.goto("/settings/app/privacy");
	const pause = page.getByRole("switch", { name: /^Pause activity sharing/ });
	await expect(pause).toBeEnabled();
	await page.evaluate(() =>
		Object.assign(window, { __holdPrivacyWrite: true }),
	);
	await pause.click();
	await expect(pause).toBeChecked();
	await page.waitForFunction(
		() => !!Reflect.get(window, "__privacyWriteHeld"),
	);
	expect((await storedPreferences(page))?.incognitoMode).toBe(false);

	await page.goto("/profile/123457009");
	await expect(
		activeProfilePane(page).locator('[data-slot="profile-status-row"]'),
	).toBeVisible();
	expect(await viewPaths(page)).toEqual([]);
	await expect
		.poll(async () => (await storedPreferences(page))?.incognitoMode)
		.toBe(true);

	await page.goto("/settings/app/privacy");
	await expect(pause).toBeChecked();
	await pause.click();
	await expect
		.poll(async () => (await storedPreferences(page))?.incognitoMode)
		.toBe(false);

	await page.goto("/profile/123457009");
	await expect.poll(() => viewPaths(page)).toEqual(["/v5/views/123457009"]);
});

for (const { label, preference, initial } of [
	{
		label: /^Pause activity sharing/,
		preference: "incognitoMode",
		initial: false,
	},
	{
		label: /^Stay online while the app is open/,
		preference: "stayOnline",
		initial: true,
	},
]) {
	test(`unattended presence stops while saving ${preference}`, async ({
		page,
	}) => {
		await page.clock.install();
		await setup(page);
		await page.goto("/settings/app/privacy");
		const setting = page.getByRole("switch", { name: label });
		await expect(setting).toBeEnabled();
		const requestCount = () =>
			page.evaluate(() =>
				Number(Reflect.get(window, "__cascadeRequests")),
			);
		const before = await requestCount();
		await page.clock.fastForward(10 * 60_000);
		await expect.poll(requestCount).toBeGreaterThan(before);

		await page.evaluate(() =>
			Object.assign(window, { __holdPrivacyWrite: true }),
		);
		await setting.click();
		await page.waitForFunction(
			() => !!Reflect.get(window, "__privacyWriteHeld"),
		);
		expect((await storedPreferences(page))?.[preference] ?? initial).toBe(
			initial,
		);
		const pausedAt = await requestCount();
		await page.clock.fastForward(10 * 60_000);
		await page.clock.runFor(200);
		expect(await requestCount()).toBe(pausedAt);

		await page.evaluate(() =>
			Reflect.get(window, "__finishPrivacyWrite")(),
		);
		await expect
			.poll(async () => (await storedPreferences(page))?.[preference])
			.toBe(!initial);
	});
}
