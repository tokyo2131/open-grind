import { expect, type Locator, type Page, test } from "@playwright/test";

import {
	animationsFinished,
	FIRST_ROUTE_COMPILE_MS,
	hoverPen,
	installTauriShim,
} from "./support/app";

test.describe.configure({ timeout: 180_000 });

function background(element: Locator): Promise<string> {
	return element.evaluate((node) => getComputedStyle(node).backgroundColor);
}

// A colour read straight after a hover can catch a transition that has not
// been registered yet. Read it once two frames pass with no animation running
// and the colour unchanged.
async function settledBackground(element: Locator): Promise<string> {
	let previous: string | null = null;
	await expect
		.poll(async () => {
			await element.page().evaluate(
				() =>
					new Promise((resolve) =>
						requestAnimationFrame(() => requestAnimationFrame(resolve)),
					),
			);
			await animationsFinished(element);
			const current = await background(element);
			const settled = current === previous;
			previous = current;
			return settled;
		})
		.toBe(true);
	return previous!;
}

async function openBrowseTab(page: Page): Promise<Locator> {
	await installTauriShim(page, { platform: "macos" });
	await page.goto("/");
	const browse = page
		.getByRole("navigation", { name: "Main" })
		.getByRole("link", { name: "Browse" });
	await browse.waitFor({ timeout: FIRST_ROUTE_COMPILE_MS });
	// Appearance hydration can transition the active pill from the fallback
	// palette. Compare settled colours, not an arbitrary animation frame.
	await expect.poll(() =>
		browse.evaluate((node) => {
			const color = getComputedStyle(node).getPropertyValue("--dock-active").trim();
			if (!color) return false;
			const probe = document.createElement("span");
			probe.style.backgroundColor = color;
			probe.hidden = true;
			node.append(probe);
			try {
				return getComputedStyle(node).backgroundColor ===
					getComputedStyle(probe).backgroundColor;
			} finally {
				probe.remove();
			}
		}),
	).toBe(true);
	await animationsFinished(browse);
	return browse;
}

test("hover styles follow a hovering pointer and stay off after a tap", async ({
	page,
}) => {
	const browse = await openBrowseTab(page);
	const resting = await settledBackground(browse);

	await browse.hover();
	await expect(page.locator("html")).toHaveAttribute("data-hover-pointer", "");
	await expect(browse).not.toHaveCSS("background-color", resting);
	const hover = await settledBackground(browse);

	await browse.tap();
	expect(
		await browse.evaluate((element) => element.matches(":hover")),
		"the tap leaves :hover on the tab",
	).toBe(true);
	await expect(page.locator("html")).not.toHaveAttribute("data-hover-pointer", "");
	await expect(browse).toHaveCSS("background-color", resting);

	const box = await browse.boundingBox();
	if (box === null) throw new Error("The Browse tab has no box");
	await page.mouse.move(box.x + box.width / 2 + 4, box.y + box.height / 2);
	await expect(page.locator("html")).toHaveAttribute("data-hover-pointer", "");
	await expect(browse).toHaveCSS("background-color", hover);
});

test("a hovering pen shows hover styles", async ({ page }) => {
	const browse = await openBrowseTab(page);
	const resting = await background(browse);

	await hoverPen({ page, target: browse });

	await expect(browse).not.toHaveCSS("background-color", resting);
});

test("a hovering pen highlights the menu item under it", async ({ page }) => {
	await installTauriShim(page, { platform: "macos" });
	await page.goto("/settings/profile");
	const position = page.getByRole("button", { name: /^Position / });
	await position.waitFor({ timeout: FIRST_ROUTE_COMPILE_MS });
	await position.tap();
	const item = page.getByRole("menuitemradio").nth(2);
	await item.waitFor();
	await expect(item).not.toBeFocused();

	await hoverPen({ page, target: item });

	await expect(item).toBeFocused();
	await expect(item).toHaveAttribute("data-highlighted");
});

test.describe("with a cursor", () => {
	test.use({ hasTouch: false });

	test("typing in a combobox highlights the first match before the mouse moves", async ({
		page,
	}) => {
		await installTauriShim(page, { platform: "macos" });
		await page.goto("/settings/profile");
		const tags = page.getByRole("combobox", { name: "Tags", exact: true });
		await tags.waitFor({ timeout: FIRST_ROUTE_COMPILE_MS });
		await tags.focus();
		await page.keyboard.type("a");

		const highlighted = page.locator(
			'[data-slot="combobox-item"][data-highlighted]',
		);
		await expect(highlighted).toHaveCount(1);
		const resting = await background(
			page
				.locator('[data-slot="combobox-item"]:not([data-highlighted])')
				.first(),
		);
		await expect(highlighted).not.toHaveCSS("background-color", resting);
	});
});
