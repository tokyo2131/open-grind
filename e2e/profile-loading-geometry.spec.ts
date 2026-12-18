import { expect, type Page, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { FIRST_ROUTE_COMPILE_MS, installTauriShim } from "./support/app";
import { expectSameBox } from "./support/box";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { activeProfilePane } from "./support/profile-pager";

const PROFILE = "/profile/100001";
const PHOTO = '[data-slot="profile-photo-row"]';
const PLACEHOLDER = '[data-slot="skeleton"]';
const STATUS = '[data-slot="profile-status-row"]';

test.use({ baseURL: DEV_SERVER_URL });
test.describe.configure({ timeout: FIRST_ROUTE_COMPILE_MS + 30_000 });

async function holdProfile(page: Page) {
	await installTauriShim(page, { platform: "ios" });
	await page.addInitScript((profilePath) => {
		let release: () => void;
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		Object.assign(window, {
			__releaseProfile: release!,
			__demoFault: async ({ path }: { path: string }) => {
				if (path === profilePath) await held;
			},
		});
	}, "/v7/profiles/100001");
	await routeDemoThroughFaultHook(page);
}

for (const width of [320, 402]) {
	test(`a loading profile anchors its summary at ${width}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 844 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		await holdProfile(page);
		await page.goto(PROFILE);

		const pane = activeProfilePane(page);
		const photo = pane.locator(PHOTO);
		const summary = pane.locator(
			`[data-slot="profile-summary-loading"], ${PHOTO} ~ div:has(> ${PLACEHOLDER})`,
		);
		await summary.waitFor({ timeout: FIRST_ROUTE_COMPILE_MS });
		const pending = await summary.evaluate((el) => {
			const parts = ["heading", "status", "actions"].map(
				(kind, index) => {
					const item =
						el.querySelector(
							`[data-slot="profile-summary-${kind}"]`,
						) ?? el.children[index];
					return item?.getBoundingClientRect().toJSON();
				},
			);
			return {
				parts,
				motion: getComputedStyle(
					el.querySelector('[data-slot="skeleton"]')!,
				).animationName,
			};
		});
		const photoBefore = await photo.boundingBox();
		await expect(summary.locator("button, a, [tabindex]")).toHaveCount(0);
		expect.soft(pending.motion).toBe("none");

		await page.evaluate(() => {
			(
				window as unknown as { __releaseProfile: () => void }
			).__releaseProfile();
		});
		const heading = pane.getByRole("heading", { level: 1 });
		const status = pane.locator(STATUS);
		const message = pane.getByRole("link", {
			name: "Message",
			exact: true,
		});
		await expect(message).toBeAttached();
		const loaded = await Promise.all([
			heading.boundingBox(),
			status.boundingBox(),
			message.boundingBox(),
		]);

		const photoAfter = await photo.boundingBox();
		expect(photoBefore).not.toBeNull();
		expect(photoAfter).not.toBeNull();
		expectSameBox({
			actual: photoBefore!,
			expected: photoAfter!,
			label: "photo",
		});
		for (const [index, label] of [
			"heading",
			"status",
			"actions",
		].entries()) {
			expect(pending.parts[index], label).toBeDefined();
			expect(loaded[index], label).not.toBeNull();
			expectSameBox({
				actual: pending.parts[index],
				expected: loaded[index]!,
				label,
				edges: ["x", "y", "height"],
			});
		}
	});
}
