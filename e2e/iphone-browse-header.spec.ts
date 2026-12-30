import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim, openGrid } from "./support/app";

test.use({
	baseURL: DEV_SERVER_URL,
	browserName: "webkit",
	viewport: { width: 390, height: 844 },
	hasTouch: true,
});

test("the iPhone Browse header collapses down, expands up, and keeps the grid in place", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await openGrid(page);
	const header = page.locator('[data-slot="browse-header"]');
	const scroller = page.locator('[data-slot="grid-scroller"]');
	await expect(header.getByRole("heading", { name: "Nearby" })).toBeVisible();

	const profileTop = (href: string) =>
		scroller.evaluate((element, href) => {
			const cell = element.querySelector(`a[href="${href}"]`);
			return cell ? Math.round(cell.getBoundingClientRect().top) : null;
		}, href);

	await scroller.evaluate((element) => {
		element.scrollTop = 240;
		element.dispatchEvent(new Event("scroll"));
	});
	await expect(header).toHaveAttribute("inert", "");
	await expect
		.poll(() =>
			header.evaluate(
				(element) => element.getBoundingClientRect().height,
			),
		)
		.toBe(0);
	const afterDown = await scroller.evaluate((element) => element.scrollTop);
	expect(afterDown).toBeGreaterThan(160);
	const tracked = await scroller.evaluate((element) => {
		const cell = [...element.querySelectorAll("a[href^='/profile/']")].find(
			(node) => node.getBoundingClientRect().bottom > 0,
		);
		return cell
			? {
					href: cell.getAttribute("href")!,
					top: Math.round(cell.getBoundingClientRect().top),
				}
			: null;
	});
	expect(tracked).not.toBeNull();

	await scroller.evaluate((element) => {
		element.scrollTop -= 60;
		element.dispatchEvent(new Event("scroll"));
	});
	await expect(header.getByRole("heading", { name: "Nearby" })).toBeVisible();
	await expect(header).not.toHaveAttribute("inert", "");
	await expect
		.poll(() =>
			header.evaluate((element) =>
				Math.round(element.getBoundingClientRect().height),
			),
		)
		.toBeGreaterThan(100);
	const afterUp = await scroller.evaluate((element) => element.scrollTop);
	expect(afterUp).toBeLessThan(afterDown);
	expect(afterUp).toBeGreaterThan(80);
	const headerHeight = await header.evaluate((element) =>
		Math.round(element.getBoundingClientRect().height),
	);
	const moved = (await profileTop(tracked!.href))! - tracked!.top;
	expect(
		Math.abs(moved - (afterDown - afterUp + headerHeight)),
	).toBeLessThanOrEqual(2);
});
