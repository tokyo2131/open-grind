import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim } from "./support/app";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { AVATAR_HOST, serveImages } from "./support/media";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 390, height: 844 } });

type Write = { path: string; body: unknown };

test("saving a profile photo reorder only writes the photo order", async ({
	page,
}) => {
	await page.route("https://**/*", (route) => route.abort());
	await serveImages(page, AVATAR_HOST);
	await installTauriShim(page, { platform: "ios" });
	await routeDemoThroughFaultHook(page);
	await page.addInitScript(() => {
		const writes: Write[] = [];
		Object.assign(window, {
			__profileWrites: writes,
			__demoFault: ({
				path,
				method,
				body,
			}: Write & { method: string }) => {
				if (method !== "PUT") return undefined;
				if (path === "/v3/me/profile/images") {
					writes.push({ path, body });
					return { status: 200, body: {} };
				}
				if (path === "/v3.1/me/profile") {
					writes.push({ path, body });
					return {
						status: 403,
						body: { message: "Unneeded fixture write" },
					};
				}
				return undefined;
			},
		});
	});

	await page.goto("/settings/profile");
	const cells = page.locator('[data-slot="media-slot-cell"]');
	await expect(cells).toHaveCount(2);
	const order = () =>
		cells
			.locator("img")
			.evaluateAll((images) =>
				images.map((image) => image.getAttribute("src")),
			);
	const original = await order();
	expect(new Set(original).size).toBe(2);

	const first = cells.first();
	await first.focus();
	await page.keyboard.press("Space");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("Enter");
	await expect.poll(order).toEqual([original[1], original[0]]);
	await expect(cells.nth(1)).toBeFocused();

	await page.getByRole("button", { name: "Save changes" }).click();
	await expect(
		page.getByText("Profile updated", { exact: true }),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Save changes" }),
	).toHaveCount(0);
	const writes = await page.evaluate(
		() =>
			(window as unknown as { __profileWrites: Write[] }).__profileWrites,
	);
	expect(writes).toEqual([
		{
			path: "/v3/me/profile/images",
			body: expect.objectContaining({
				primaryImageHash: expect.any(String),
				secondaryImageHashes: [expect.any(String)],
			}),
		},
	]);
});
