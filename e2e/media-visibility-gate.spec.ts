import { expect, type Page, test } from "@playwright/test";

import {
	PREFETCH_MARGIN_PX,
	TRANSPARENT_PIXEL,
} from "../src/lib/util/load-when-visible";
import { OVERSCAN_PX } from "../src/lib/util/virtual-window.svelte";
import { GRID_SCROLLER, installTauriShim, openGrid } from "./support/app";
import { loadGridPages } from "./support/grid-window";
import { AVATAR_HOST, serveImages } from "./support/media";

const PROFILE_LINK = 'a[href^="/profile/"]';

const JUMP_PAST_MOUNTED_BAND = 3000;

type Tile = { armed: boolean; gapBelow: number; onScreen: boolean };

async function openGridWithPagesLoaded(page: Page) {
	test.setTimeout(180_000);
	await installTauriShim(page, { platform: "macos" });
	await serveImages(page, AVATAR_HOST);
	await openGrid(page);
	await page.locator(PROFILE_LINK).first().waitFor({ timeout: 60_000 });
	await loadGridPages(page, { pages: 5 });
}

async function scrollTo(page: Page, top: number) {
	await page.evaluate(
		({ selector, offset }) => {
			document.querySelector(selector)!.scrollTo({ top: offset });
		},
		{ selector: GRID_SCROLLER, offset: top },
	);
	await page.waitForTimeout(400);
}

// The grid mounts rows up to OVERSCAN_PX (plus a partial row) below the view.
// A fixed jump can land where that cut-off falls exactly on a row boundary,
// leaving a single row past the prefetch margin whatever the app does, so pick
// the offset near `near` that puts the cut-off a quarter row past a row top.
async function rowAlignedOffset(page: Page, near: number): Promise<number> {
	const { firstRowTop, rowStride, viewport } = await page.evaluate(
		({ selector, link }) => {
			const scroller = document.querySelector(selector)!;
			const view = scroller.getBoundingClientRect();
			const tops = [
				...new Set(
					[...document.querySelectorAll(`${link} img`)].map(
						(img) =>
							img.getBoundingClientRect().top -
							view.top +
							scroller.scrollTop,
					),
				),
			].sort((a, b) => a - b);
			return {
				firstRowTop: tops[0]!,
				rowStride: tops[1]! - tops[0]!,
				viewport: view.height,
			};
		},
		{ selector: GRID_SCROLLER, link: PROFILE_LINK },
	);
	const phase = 0.25;
	const reach = viewport + OVERSCAN_PX - firstRowTop;
	const rows = Math.round((near + reach) / rowStride - phase);
	return (rows + phase) * rowStride - reach;
}

function tiles(page: Page, placeholder: string): Promise<Tile[]> {
	return page.evaluate(
		({ selector, link, blank }) => {
			const view = document
				.querySelector(selector)!
				.getBoundingClientRect();
			return [...document.querySelectorAll(`${link} img`)].map((img) => {
				const rect = img.getBoundingClientRect();
				return {
					armed: img.getAttribute("src") !== blank,
					gapBelow: rect.top - view.bottom,
					onScreen: rect.bottom > view.top && rect.top < view.bottom,
				};
			});
		},
		{ selector: GRID_SCROLLER, link: PROFILE_LINK, blank: placeholder },
	);
}

test.describe("media visibility gate", () => {
	test("loads what is on screen and holds back what is far below", async ({
		page,
	}) => {
		await openGridWithPagesLoaded(page);

		for (const near of [
			JUMP_PAST_MOUNTED_BAND,
			JUMP_PAST_MOUNTED_BAND * 2,
			JUMP_PAST_MOUNTED_BAND * 3,
		]) {
			await scrollTo(page, await rowAlignedOffset(page, near));
			const mounted = await tiles(page, TRANSPARENT_PIXEL);

			const onScreen = mounted.filter((tile) => tile.onScreen);
			expect(onScreen.length).toBeGreaterThan(4);
			expect(onScreen.filter((tile) => !tile.armed)).toHaveLength(0);

			const farBelow = mounted.filter(
				(tile) => tile.gapBelow > PREFETCH_MARGIN_PX,
			);
			expect(farBelow.length).toBeGreaterThan(2);
			expect(farBelow.filter((tile) => tile.armed)).toHaveLength(0);
		}
	});

	test("arms a held-back tile once it is scrolled into view", async ({
		page,
	}) => {
		await openGridWithPagesLoaded(page);
		await scrollTo(page, JUMP_PAST_MOUNTED_BAND);

		const before = await tiles(page, TRANSPARENT_PIXEL);
		const target = before
			.filter((tile) => tile.gapBelow > PREFETCH_MARGIN_PX)
			.sort((a, b) => a.gapBelow - b.gapBelow)[0];
		expect(target).toBeDefined();
		expect(target!.armed).toBe(false);

		await scrollTo(page, JUMP_PAST_MOUNTED_BAND + target!.gapBelow + 300);

		const after = await tiles(page, TRANSPARENT_PIXEL);
		const onScreen = after.filter((tile) => tile.onScreen);
		expect(onScreen.length).toBeGreaterThan(4);
		expect(onScreen.filter((tile) => !tile.armed)).toHaveLength(0);
	});

	test("shows photos again on the way back up", async ({ page }) => {
		await openGridWithPagesLoaded(page);
		await scrollTo(page, JUMP_PAST_MOUNTED_BAND * 3);
		await scrollTo(page, 0);

		const mounted = await tiles(page, TRANSPARENT_PIXEL);
		const onScreen = mounted.filter((tile) => tile.onScreen);

		expect(onScreen.length).toBeGreaterThan(4);
		expect(onScreen.filter((tile) => !tile.armed)).toHaveLength(0);
	});
});
