import { expect, type Page, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { seedPreferences } from "./support/app-data";

test.use({ isMobile: true });

const ROW = '[data-ios-list] > [data-slot="item"]';

async function openSettings(
	page: Page,
	path: string,
	scale: number,
	ready = ROW,
) {
	await page.route("https://**/*", (route) => route.abort());
	await installTauriShim(page, { platform: "ios" });
	if (path.includes("/notifications"))
		await page.addInitScript(() => {
			const state = window as unknown as {
				__TAURI_INTERNALS__: {
					invoke: (
						command: string,
						args?: unknown,
						options?: unknown,
					) => Promise<unknown>;
				};
			};
			const native = state.__TAURI_INTERNALS__;
			const invoke = native.invoke;
			native.invoke = async (command, args, options) => {
				if (command === "push_ios_delivery") return "direct";
				if (command === "push_notification_permission")
					return { granted: true, state: "granted" };
				if (command === "push_mode") return "fast";
				return invoke(command, args, options);
			};
		});
	await seedPreferences(page, {
		preferences: { onboardingComplete: true, notificationsEnabled: false },
	});
	await page.goto(path);
	await expect(page.locator(ready).first()).toBeVisible();
	// Match the web styles supplied by the native Dynamic Type bridge.
	await page.evaluate((textScale) => {
		const root = document.documentElement;
		root.style.setProperty("text-size-adjust", `${textScale * 100}%`);
		root.style.setProperty(
			"-webkit-text-size-adjust",
			`${textScale * 100}%`,
		);
		root.dataset.systemTextScale = String(textScale);
		root.dataset.textScaleTier =
			textScale >= 1.6 ? "accessibility" : "default";
	}, scale);
}

const cases = [
	{
		title: "App Settings at 320px and 200%",
		path: "/settings/app?locale=en-XA",
		width: 320,
		scale: 2,
	},
	{
		title: "Account Settings at 320px and 200%",
		path: "/settings/account?locale=en-XA",
		width: 320,
		scale: 2,
	},
	{
		title: "App Settings at regular size",
		path: "/settings/app",
		width: 430,
		scale: 1,
	},
] as const;

for (const { title, path, width, scale } of cases) {
	test(`${title} keeps grouped-row text and chevrons visible`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 844 });
		await openSettings(page, path, scale);

		const issues = await page.locator(ROW).evaluateAll((rows) =>
			rows.flatMap((row) => {
				const bounds = row.getBoundingClientRect();
				const action = row
					.querySelector('[data-slot="item-actions"] svg')
					?.getBoundingClientRect();
				const leading = row
					.querySelector('[data-slot="item-media"]')
					?.getBoundingClientRect();
				const labels = row.querySelectorAll<HTMLElement>(
					'[data-slot="item-title"], [data-slot="item-description"], [data-slot="language-setting-current"]',
				);
				const problems: string[] = [];
				if (
					bounds.height < 48 ||
					bounds.left < 0 ||
					bounds.right > innerWidth + 1
				)
					problems.push("row edge");
				const style = getComputedStyle(row);
				if (
					[
						style.borderTopWidth,
						style.borderLeftWidth,
						style.borderRightWidth,
					].some((edge) => edge !== "0px")
				)
					problems.push("boxed separator");
				if (
					!leading ||
					!action ||
					Array.from(labels).some((label) => {
						const box = label.getBoundingClientRect();
						return (
							label.scrollWidth > label.clientWidth + 1 ||
							label.scrollHeight > label.clientHeight + 1 ||
							box.left + 1 < leading.right ||
							box.right > action.left + 1
						);
					})
				)
					problems.push("glyph or clipped label");
				return problems.map((problem) => ({
					row: row.textContent?.trim(),
					problem,
				}));
			}),
		);
		expect(issues).toEqual([]);
	});
}

const switchPages = [
	{
		title: "Privacy switches at 320px and 200%",
		path: "/settings/account/privacy?locale=en-XA",
		width: 320,
		scale: 2,
	},
	{
		title: "Display switches at regular size",
		path: "/settings/app/display",
		width: 430,
		scale: 1,
	},
	{
		title: "Notification switches at 320px and 200%",
		path: "/settings/app/notifications?locale=en-XA",
		width: 320,
		scale: 2,
	},
] as const;

for (const { title, path, width, scale } of switchPages) {
	test(`${title} keep one switch style inside the grouped list`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 844 });
		await openSettings(
			page,
			path,
			scale,
			"[data-ios-list] [data-switch-field]",
		);
		const fields = page.locator("[data-ios-list] [data-switch-field]");
		await expect(fields.first()).toBeVisible();
		const issues = await fields.evaluateAll((rows) => {
			const sizes = new Set<string>();
			return rows.flatMap((row) => {
				const bounds = row.getBoundingClientRect();
				const control = row
					.querySelector('[role="switch"]')
					?.getBoundingClientRect();
				const style = getComputedStyle(row);
				const problems: string[] = [];
				if (
					bounds.height < 48 ||
					bounds.left < 0 ||
					bounds.right > innerWidth + 1
				)
					problems.push("row edge");
				if (
					[
						style.borderTopWidth,
						style.borderLeftWidth,
						style.borderRightWidth,
					].some((edge) => edge !== "0px")
				)
					problems.push("boxed switch");
				if (!control || control.width < 40 || control.height < 20)
					problems.push("switch size");
				else sizes.add(`${control.width}x${control.height}`);
				if (sizes.size > 1) problems.push("mixed switch size");
				return problems.map((problem) => ({
					row: row.textContent?.trim(),
					problem,
				}));
			});
		});
		expect(issues).toEqual([]);
	});
}
