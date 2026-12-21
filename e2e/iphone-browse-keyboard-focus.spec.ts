import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim, openGrid } from "./support/app";
import { focusedProblems } from "./support/focus";

const GRID = '[data-slot="grid-cells"]';
const ACTIVE_TILE = `${GRID} a[href^="/profile/"]:focus-visible`;

test.use({
	baseURL: DEV_SERVER_URL,
	viewport: { width: 390, height: 680 },
	hasTouch: true,
});

test("iPhone keyboard focus stays visible while Browse scrolls across virtual rows", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openGrid(page);
	await page.evaluate(() => {
		document.documentElement.style.setProperty("--safe-area-top", "47px");
		document.documentElement.style.setProperty(
			"--safe-area-bottom",
			"34px",
		);
	});

	const grid = page.locator(GRID);
	const header = page.locator('[data-slot="browse-header"]');
	const dock = page.locator('[data-slot="navbar"] .reference-tabs');
	const scroller = page.locator('[data-slot="grid-scroller"]');
	await expect(dock).toBeVisible();
	await grid.locator('a[href^="/profile/"]').nth(1).focus();
	await expect
		.poll(() =>
			grid.evaluate(
				(el) =>
					getComputedStyle(el).gridTemplateColumns.split(" ").length,
			),
		)
		.toBe(3);

	const visited = new Set<string>();
	for (const key of [
		"ArrowDown",
		"PageDown",
		...Array<string>(10).fill("ArrowDown"),
		"PageUp",
		"ArrowUp",
	]) {
		await page.keyboard.press(key);
		const active = page.locator(ACTIVE_TILE);
		await expect(active).toHaveCount(1);
		const href = await active.getAttribute("href");
		await expect
			.poll(async () => {
				const tileBox = await active.boundingBox();
				const headBox = await header.boundingBox();
				const frameBox = await scroller.boundingBox();
				if (!tileBox || !headBox || !frameBox) return false;
				return (
					tileBox.y >=
					Math.max(frameBox.y, headBox.y + headBox.height) - 1
				);
			})
			.toBe(true);
		const tile = (await active.boundingBox())!;
		const frame = (await scroller.boundingBox())!;
		const rail = (await dock.boundingBox())!;
		const head = (await header.boundingBox())!;
		const label = `${key} ${href}`;
		expect
			.soft(tile.y, label)
			.toBeGreaterThanOrEqual(
				Math.max(frame.y, head.y + head.height) - 1,
			);
		expect
			.soft(tile.y + tile.height, label)
			.toBeLessThanOrEqual(Math.min(frame.y + frame.height, rail.y) + 1);
		expect.soft(await focusedProblems(page), label).toEqual([]);
		if (href) visited.add(href);
	}
	expect(visited.size).toBeGreaterThan(10);
	await expect(grid).toHaveAttribute("data-rows-above", "true");
});
