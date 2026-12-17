import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { DEMO_GEOHASH, installTauriShim } from "./support/app";
import { seedPreferences } from "./support/app-data";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { serveDemoImages } from "./support/media";
import { goToRightNow } from "./support/right-now";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 360, height: 640 } });

test("accepting a Right Now request asks before disclosing your profile", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			geohash: DEMO_GEOHASH,
			onboardingComplete: true,
			autoUpdateLocation: false,
		},
	});
	await page.route("https://**", (route) => route.abort());
	await serveDemoImages(page.context());
	await page.addInitScript(() => {
		const start = Date.now();
		const received: unknown[] = [];
		const post = {
			id: 254,
			profileId: 858,
			activeText: null,
			moderatedText: null,
			posted: start - 1000,
			expiration: start + 600_000,
			postStatus: "ACTIVE",
			isDiscreet: "DISCREET",
			boostUpsellOfferAvailableUntil: null,
			hosting: false,
			lat: null,
			lon: null,
			locationRadius: 0,
			media: [],
			shareLocation: "NONE",
			sharedFields: [],
		};
		Object.assign(window, {
			__rightNowRequestDecisions: received,
			__demoFault: ({
				path,
				method,
				body,
			}: {
				path: string;
				method: string;
				body: unknown;
			}) => {
				if (path === "/v3/rightnow/active-post" && method === "GET")
					return { status: 200, body: { post } };
				if (
					path === "/v1/rightnow/requests/inbox" &&
					method === "GET"
				) {
					return {
						status: 200,
						body: {
							requests: [
								{
									id: 51,
									profileId: 77,
									displayName: "Synthetic sender",
									postId: post.id,
									status: received.length
										? "ACCEPTED"
										: "PENDING",
									createdAt: start,
									updatedAt: start,
								},
							],
						},
					};
				}
				if (path === "/v1/rightnow/requests/51" && method === "PUT") {
					received.push(body);
					return { status: 204, body: null };
				}
			},
		});
	});
	await routeDemoThroughFaultHook(page);
	const decisions = () =>
		page.evaluate(() => Reflect.get(window, "__rightNowRequestDecisions"));
	await goToRightNow(page);
	await page.getByRole("button", { name: "Right Now Requests" }).click();
	const dialog = page.getByRole("dialog", { name: "Right Now Requests" });
	await expect(dialog.getByText("Synthetic sender")).toBeVisible();
	const accept = dialog.getByRole("button", { name: "Accept request" });
	await accept.click();
	const cancel = dialog.getByRole("button", { name: "Cancel" });
	await expect(cancel).toBeFocused();
	await expect(dialog.getByText(/reveals your profile/)).toBeVisible();
	expect(await decisions()).toEqual([]);
	await cancel.click();
	await expect(accept).toBeFocused();
	await accept.click();
	await accept.click();
	await expect(dialog.getByText("No pending requests.")).toBeVisible();
	await expect(
		dialog.getByRole("button", { name: "Refresh requests" }),
	).toBeFocused();
	expect(await decisions()).toEqual([{ status: "ACCEPTED" }]);
});

test("a discreet Right Now post has a confirmed request action, not a revealed author", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: {
			geohash: DEMO_GEOHASH,
			onboardingComplete: true,
			autoUpdateLocation: false,
		},
	});
	await page.route("https://**", (route) => route.abort());
	await serveDemoImages(page.context());
	await page.addInitScript(() => {
		const start = Date.now();
		const submissions: unknown[] = [];
		Object.assign(window, {
			__rightNowRequestSubmissions: submissions,
			__demoFault: ({
				path,
				method,
				body,
			}: {
				path: string;
				method: string;
				body: unknown;
			}) => {
				if (/^\/v[456]\/rightnow\/feed\?/.test(path)) {
					const base = {
						text: "Synthetic discreet post",
						posted: start - 4000,
						expiration: start + 600_000,
						hosting: false,
						media: [],
						profileFields: {},
					};
					return {
						status: 200,
						body: {
							viewerCount: 0,
							items: [
								{
									type: "discreet_right_now_post_v1",
									data: { ...base, id: 419 },
								},
								{
									type: "discreet_locked_post_v1",
									data: {
										...base,
										id: 420,
										text: "Synthetic locked post",
									},
								},
							],
						},
					};
				}
				if (
					path === "/v1/rightnow/requests/outbox" &&
					method === "GET"
				) {
					return {
						status: 200,
						body: {
							requests: submissions.length
								? [
										{
											postId: 419,
											status: "PENDING",
											recipientProfileId: null,
											createdAt: start,
											updatedAt: start,
										},
									]
								: [],
						},
					};
				}
				if (path === "/v1/rightnow/requests" && method === "POST") {
					submissions.push(body);
					return { status: 201, body: null };
				}
			},
		});
	});
	await routeDemoThroughFaultHook(page);
	const submissions = () =>
		page.evaluate(() =>
			Reflect.get(window, "__rightNowRequestSubmissions"),
		);
	await goToRightNow(page);
	const card = page.getByRole("article", { name: "Synthetic discreet post" });
	const ask = card.getByRole("button", { name: "Ask to chat" });
	await expect(
		page
			.getByRole("article", { name: "Synthetic locked post" })
			.getByRole("button", { name: "Ask to chat" }),
	).toHaveCount(0);
	await ask.click();
	const modal = page.getByRole("dialog", { name: "Ask to chat" });
	const send = modal.getByRole("button", { name: "Send request" });
	await expect(modal.getByText(/see your profile/)).toBeVisible();
	expect(await submissions()).toEqual([]);
	await send.click();
	await expect(modal.getByText("Request sent.")).toBeVisible();
	expect(await submissions()).toEqual([{ postId: 419 }]);
	await modal.getByRole("button", { name: "Close" }).click();
	await ask.click();
	await expect(modal.getByText("Waiting for a reply.")).toBeVisible();
	await expect(send).toHaveCount(0);
	expect(await submissions()).toEqual([{ postId: 419 }]);
});
