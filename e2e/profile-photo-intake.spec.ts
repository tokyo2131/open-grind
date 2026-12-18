import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { backLink, installTauriShim } from "./support/app";
import { AVATAR_HOST, serveImages } from "./support/media";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 390, height: 844 } });

test("leaving Edit Profile ignores a late mocked photo failure", async ({
	page,
}) => {
	test.skip(
		process.env.NIGHTGILT_PROFILE_INTAKE_FIXTURE !== "1",
		"Needs the screenshot-enabled demo server; uploads stay disabled in the normal demo.",
	);
	await page.route("https://**/*", (route) => route.abort());
	await serveImages(page, AVATAR_HOST);
	await installTauriShim(page, { platform: "ios" });
	await page.route(
		/\/src\/lib\/api\/users\/profiles\.ts(\?.*)?$/,
		async (route) => {
			const response = await route.fetch();
			const source = await response.text();
			const seam =
				/const answered = await sceneFaultResponse\(\{\s*method:\s*"POST",\s*path,?\s*\}\);/;
			if (!seam.test(source))
				throw new Error("Demo photo upload fixture seam changed");

			await route.fulfill({
				response,
				body: source.replace(
					seam,
					"const answered = await globalThis.__holdPhotoFixture(path);",
				),
			});
		},
	);
	await page.addInitScript(() => {
		let uploads = 0;
		Object.assign(window, {
			__fixtureUploads: () => uploads,
			__holdPhotoFixture: () => {
				uploads++;
				return new Promise((_resolve, reject) => {
					Object.assign(window, {
						__rejectPhotoFixture: () =>
							reject(new Error("Synthetic failure")),
					});
				});
			},
		});
	});

	await page.goto("/settings/profile");
	await page.getByRole("button", { name: "Add photos" }).click();
	const chooser = page.waitForEvent("filechooser");
	await page.getByRole("button", { name: "Upload photos" }).click();
	await (
		await chooser
	).setFiles({
		name: "synthetic.png",
		mimeType: "image/png",
		buffer: Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/MJ0AAAAASUVORK5CYII=",
			"base64",
		),
	});

	const pending = page.getByRole("img", { name: "Uploading profile photo" });
	await expect(pending).toBeVisible();
	await backLink(page).click();
	await expect(page).not.toHaveURL(/\/settings\/profile$/);
	await expect(page.locator('[data-slot="media-slot-grid"]')).toHaveCount(0);

	const attempts = await page.evaluate(async () => {
		const host = window as unknown as {
			__fixtureUploads: () => number;
			__rejectPhotoFixture: () => void;
		};
		host.__rejectPhotoFixture();
		// Let the rejected upload and any resulting component work settle.
		await new Promise((resolve) => requestAnimationFrame(resolve));
		return host.__fixtureUploads();
	});
	expect(attempts).toBe(1);
	await expect(
		page.getByText("Couldn’t upload photo", { exact: true }),
	).toHaveCount(0);
});
