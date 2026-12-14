import { expect, test } from "@playwright/test";

import { installTauriShim, openGrid } from "./support/app";
import { openComposerSheet } from "./support/drawer";

test.use({ viewport: { width: 390, height: 844 } });

test("iPhone Browse retains three square columns and a detached five-tab dock", async ({
	page,
}, info) => {
	await installTauriShim(page, { platform: "ios" });
	await openGrid(page);
	const dock = page.locator('[data-slot="navbar"] .ios-dock');
	await expect(dock.getByRole("link")).toHaveCount(5);
	const dockBox = (await dock.boundingBox())!;
	expect(dockBox.x).toBeGreaterThanOrEqual(12);
	expect(dockBox.x + dockBox.width).toBeLessThanOrEqual(378);

	const grid = page.locator('[data-slot="grid-cells"]');
	const links = grid.getByRole("link");
	await expect(links.first()).toBeVisible();
	const columns = await grid.evaluate(
		(node) =>
			getComputedStyle(node).gridTemplateColumns.trim().split(/\s+/)
				.length,
	);
	expect(columns).toBe(3);
	const tile = (await links.first().boundingBox())!;
	expect(Math.abs(tile.height - tile.width)).toBeLessThan(2);
	await page.screenshot({ path: info.outputPath("browse.png") });

	await page.getByRole("button", { name: "Change location" }).click();
	const chooser = page.getByRole("dialog", { name: "Choose Location" });
	await expect(chooser).toBeVisible();

	const map = chooser.locator(".leaflet-container");
	await expect(map).toBeVisible();
	await expect
		.poll(async () => (await map.boundingBox())?.height ?? 0)
		.toBeGreaterThan(160);
	const save = chooser.getByRole("button", { name: "Save", exact: true });
	await expect(save).toBeInViewport({ ratio: 1 });
	await expect
		.poll(async () => {
			const bounds = await save.boundingBox();
			return bounds ? bounds.y + bounds.height : 844;
		})
		.toBeLessThanOrEqual(780);
	const sheet = (await chooser.boundingBox())!;
	expect(sheet.height).toBeLessThan(844 * 0.8);
	await page.screenshot({ path: info.outputPath("location.png") });
	await page.keyboard.press("Escape");
	await expect(chooser).not.toBeVisible();

	await dock.getByRole("link", { name: "Me" }).click();
	await expect(
		page.getByRole("heading", { name: "Me", exact: true }),
	).toBeVisible();
	await expect(page.locator('[data-slot="me-version"]')).toContainText(
		"Nightgilt",
	);
	await expect(page.locator('[data-slot="me-version"]')).not.toContainText(
		"OpenGrind/",
	);
	await page.screenshot({ path: info.outputPath("settings.png") });
});

test("iPhone attachment sheet puts camera and photo library in the same row", async ({
	page,
}, info) => {
	await openComposerSheet(page, {
		trigger: "Add attachment",
		platform: "ios",
		stretchPanel: false,
	});
	const camera = page.getByRole("button", { name: "Camera", exact: true });
	const library = page.getByRole("button", {
		name: "Photo Library",
		exact: true,
	});
	await expect(camera).toBeVisible();
	await expect(library).toBeVisible();
	const left = (await camera.boundingBox())!;
	const right = (await library.boundingBox())!;
	expect(Math.abs(left.y - right.y)).toBeLessThan(2);
	expect(left.x + left.width).toBeLessThan(right.x);
	await expect(page.getByRole("tab", { name: "Albums" })).toBeVisible();
	await expect(page.getByRole("tab", { name: "Location" })).toBeVisible();
	await page.screenshot({ path: info.outputPath("attachments.png") });
});
