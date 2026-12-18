import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { DEMO_GEOHASH, installTauriShim } from "./support/app";
import { seedPreferences } from "./support/app-data";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { serveDemoImages } from "./support/media";
import { goToRightNow } from "./support/right-now";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 360, height: 640 } });

test("the compact feed only advertises unseen posts while they are still active", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await page.clock.install({ time: new Date("2026-12-15T12:00:00Z") });
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			geohash: DEMO_GEOHASH,
			onboardingComplete: true,
			stayOnline: true,
			autoUpdateLocation: false,
		},
	});
	await serveDemoImages(page.context());
	await page.addInitScript(() => {
		type Poll = {
			phase: "base" | "hold" | "released" | "active";
			finish?: () => void;
			activeReplies: number;
		};
		const poll: Poll = { phase: "base", activeReplies: 0 };
		const start = Date.now();
		const makePost = (id: number, expiration: number) => ({
			type: "right_now_post_v3",
			data: {
				id,
				profileId: id,
				displayName: "Synthetic profile",
				text: `Fixture post ${id}`,
				media: [],
				distance: 50,
				hosting: false,
				posted: start - 1000,
				expiration,
				recentlyChatted: false,
				favorite: false,
			},
		});
		const baseline = Array.from({ length: 20 }, (_, i) =>
			makePost(120000 + i, start + 60 * 60_000),
		);
		const serve = (items = baseline) => ({
			status: 200,
			body: { items, viewerCount: 0 },
		});
		Object.assign(window, {
			__expiryFixture: poll,
			__demoFault: ({ path }: { path: string }) => {
				if (!/^\/v[456]\/rightnow\/feed\?/.test(path)) return;
				if (poll.phase === "hold") {
					const expiry = Date.now() + 1000;
					poll.phase = "released";
					return new Promise((resolve) => {
						poll.finish = () =>
							resolve(
								serve([makePost(120021, expiry), ...baseline]),
							);
					});
				}
				if (poll.phase === "active") {
					poll.activeReplies += 1;
					return serve([
						makePost(120022, start + 5 * 60_000),
						...baseline,
					]);
				}
				return serve();
			},
		});
	});
	await routeDemoThroughFaultHook(page);
	await goToRightNow(page);
	await expect(
		page.getByRole("heading", { name: "Fixture post 120000" }),
	).toBeVisible();
	const scroller = page.locator('[data-slot="right-now-scroller"]');
	await scroller.evaluate((node) => {
		node.scrollTop = 400;
	});
	await expect
		.poll(() => scroller.evaluate((node) => node.scrollTop))
		.toBe(400);
	const badge = page.getByRole("button", { name: /New posts/ });
	const top = page.getByRole("button", {
		name: "Scroll to top",
		exact: true,
	});
	await expect(top).toBeVisible();

	await page.evaluate(() => {
		Reflect.get(window, "__expiryFixture").phase = "hold";
	});
	await page.clock.fastForward(120_000);
	await page.waitForFunction(() =>
		Boolean(Reflect.get(window, "__expiryFixture").finish),
	);
	await page.clock.fastForward(2000);
	await page.evaluate(() => {
		Reflect.get(window, "__expiryFixture").finish();
	});
	await page.clock.runFor(100);
	await expect(badge).toHaveCount(0);
	await expect(top).toBeVisible();

	await page.evaluate(() => {
		Reflect.get(window, "__expiryFixture").phase = "active";
	});
	await page.clock.fastForward(120_000);
	await expect(badge).toBeVisible();
	await page.clock.fastForward(60_000);
	await expect(badge).toHaveCount(0);
	await expect(top).toBeVisible();
	await expect
		.poll(() => scroller.evaluate((node) => node.scrollTop))
		.toBe(400);
});
