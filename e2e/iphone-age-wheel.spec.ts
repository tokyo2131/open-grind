import { expect, test } from "@playwright/test";
import sharp from "sharp";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim } from "./support/app";

test.use({
	baseURL: DEV_SERVER_URL,
	browserName: "webkit",
	viewport: { width: 390, height: 844 },
	deviceScaleFactor: 1,
	hasTouch: true,
});

test("the iPhone age wheel paints the selected age in the center", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await page.goto("/settings/profile");
	const wheel = page.getByRole("slider", { name: "Age" });
	await wheel.waitFor({ timeout: 120_000 });
	await wheel.scrollIntoViewIfNeeded();
	await expect(wheel).toHaveAttribute("aria-valuenow", "30");
	await wheel.evaluate((node) => {
		const value = node.getAttribute("aria-valuenow");
		for (const slide of node.querySelectorAll("[data-wheel-value]")) {
			const el = slide as HTMLElement;
			el.style.color =
				slide.getAttribute("data-wheel-value") === value
					? "rgb(255, 0, 0)"
					: "rgb(0, 0, 255)";
		}
	});
	const shot = await wheel.screenshot();
	const { data, info } = await sharp(shot)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const x = Math.round(info.width / 2);
	const y = Math.round(info.height / 2);
	let red = 0;
	let blue = 0;
	for (let dy = -10; dy <= 10; dy++) {
		for (let dx = -20; dx <= 20; dx++) {
			const i = ((y + dy) * info.width + (x + dx)) * 4;
			const r = data[i] ?? 0;
			const b = data[i + 2] ?? 0;
			if (r > 140 && b < 80) red += 1;
			if (b > 140 && r < 80) blue += 1;
		}
	}
	expect(red).toBeGreaterThan(blue);
});
