import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";

test("the iPhone conversation search field stays wide enough to read", async ({
	page,
}) => {
	test.setTimeout(90_000);
	await installTauriShim(page, { platform: "ios" });
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/chat/100001:123456000");
	await page.getByRole("button", { name: "Search messages" }).click();
	const field = page.getByRole("searchbox", {
		name: "Search this conversation",
	});
	await expect(field).toBeVisible();
	await expect(field).toHaveAttribute(
		"placeholder",
		"Search this conversation",
	);
	const fits = await field.evaluate((node) => {
		const input = node as HTMLInputElement;
		const style = getComputedStyle(input);
		const canvas = document.createElement("canvas");
		const context = canvas.getContext("2d");
		if (!context) return false;
		context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
		const text = context.measureText(input.placeholder).width;
		const pad =
			parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
		return text + pad <= input.clientWidth + 0.5;
	});
	expect(fits).toBe(true);
});

test("the iPhone conversation search placeholder fits at 375 px", async ({
	page,
}) => {
	test.setTimeout(90_000);
	await installTauriShim(page, { platform: "ios" });
	await page.setViewportSize({ width: 375, height: 812 });
	await page.goto("/chat/100001:123456000");
	await page.getByRole("button", { name: "Search messages" }).click();
	const field = page.getByRole("searchbox", {
		name: "Search this conversation",
	});
	await expect(field).toBeVisible();
	const fits = await field.evaluate((node) => {
		const input = node as HTMLInputElement;
		const style = getComputedStyle(input);
		const canvas = document.createElement("canvas");
		const context = canvas.getContext("2d");
		if (!context) return false;
		context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
		const text = context.measureText(input.placeholder).width;
		const pad =
			parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
		return text + pad <= input.clientWidth + 0.5;
	});
	expect(fits).toBe(true);
});
