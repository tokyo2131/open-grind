import { expect, test } from "@playwright/test";

import { installTauriShim, openGrid } from "./support/app";
import { openComposerSheet } from "./support/drawer";
import { CHAT_MEDIA_HOST, serveImages } from "./support/media";

test.use({ viewport: { width: 390, height: 844 } });

test("iPhone Browse retains three square columns and the reference four-tab rail", async ({
	page,
}, info) => {
	await installTauriShim(page, { platform: "ios" });
	await openGrid(page);
	const dock = page.locator('[data-slot="navbar"] .reference-tabs');
	await expect(dock.getByRole("link")).toHaveCount(4);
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

	await dock.getByRole("link", { name: "You" }).click();
	await expect(
		page.getByRole("heading", { name: "You", exact: true }),
	).toBeVisible();
	await expect(page.locator('[data-slot="me-version"]')).toContainText(
		"Nightgilt",
	);
	await expect(page.locator('[data-slot="me-version"]')).not.toContainText(
		"OpenGrind/",
	);
	await page.screenshot({ path: info.outputPath("settings.png") });
});

test("the location picker keeps Save above the home area on a short iPhone viewport", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 640 });
	await installTauriShim(page, { platform: "ios" });
	await openGrid(page);
	await page.evaluate(() => {
		document.documentElement.style.setProperty("--safe-area-top", "47px");
		document.documentElement.style.setProperty(
			"--safe-area-bottom",
			"34px",
		);
	});
	await page.getByRole("button", { name: "Change location" }).click();
	const chooser = page.getByRole("dialog", { name: "Choose Location" });
	const save = chooser.getByRole("button", { name: "Save", exact: true });
	await expect(save).toBeInViewport({ ratio: 1 });
	await expect
		.poll(async () => {
			const bounds = await save.boundingBox();
			return bounds ? bounds.y + bounds.height : 640;
		})
		.toBeLessThanOrEqual(640 - 64);
	const bounds = (await chooser.boundingBox())!;
	expect(bounds.y).toBeGreaterThanOrEqual(47);
	expect(bounds.y + bounds.height).toBeLessThanOrEqual(640 - 34);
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

test("Browse collapses on downward scroll, restores across tabs, and returns to the top on reselect", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await openGrid(page);
	const header = page.locator('[data-slot="browse-header"]');
	const scroller = page.locator('[data-slot="grid-scroller"]');
	const dock = page.getByRole("navigation", { name: "Main", exact: true });
	await expect(header.getByRole("heading", { name: "Nearby" })).toBeVisible();
	await scroller.evaluate((element) => (element.scrollTop = 240));
	await expect(header).toHaveAttribute("inert", "");
	await expect.poll(async () => (await header.boundingBox())?.height).toBe(0);
	await expect(dock.locator(".reference-tabs")).toHaveCSS("opacity", "1");
	await expect(dock.getByRole("link", { name: "Browse" })).toBeInViewport();
	await dock.getByRole("link", { name: "Activity" }).click();
	await expect(page).toHaveURL(/\/right-now$/);
	await expect(
		page.locator('[data-slot="right-now-scroller"]'),
	).toBeVisible();
	await dock.getByRole("link", { name: "Browse" }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(scroller).toBeVisible();
	await expect
		.poll(() => scroller.evaluate((element) => element.scrollTop))
		.toBeGreaterThan(160);
	await expect(header).toHaveAttribute("inert", "");
	await scroller.evaluate((element) => (element.scrollTop -= 60));
	await expect(header.getByRole("heading", { name: "Nearby" })).toBeVisible();
	await dock.getByRole("link", { name: "Browse" }).click();
	await expect
		.poll(() => scroller.evaluate((element) => element.scrollTop))
		.toBe(0);
});

test("the approved reference keeps existing profile and inbox actions live", async ({
	page,
}, info) => {
	await installTauriShim(page, { platform: "ios" });
	await openGrid(page);
	const nav = page.getByRole("navigation", { name: "Main", exact: true });
	await expect(nav.getByRole("link")).toHaveText([
		"Browse",
		"Activity",
		"Inbox",
		"You",
	]);

	await nav.getByRole("link", { name: "Activity", exact: true }).click();
	const feed = page.locator('[data-slot="right-now-scroller"]');
	const toolbar = page.getByRole("toolbar").first();
	await expect(feed).toBeVisible();
	const toolbarBox = (await toolbar.boundingBox())!;
	const feedBox = (await feed.boundingBox())!;
	expect(feedBox.y).toBeGreaterThanOrEqual(toolbarBox.y + toolbarBox.height);
	await expect(toolbar).toHaveCSS("flex-wrap", "nowrap");
	await page.screenshot({ path: info.outputPath("activity.png") });
	await expect(
		page.getByRole("link", { name: "Interest", exact: true }),
	).toBeVisible();
	await page
		.getByRole("link", { name: "Interest", exact: true })
		.scrollIntoViewIfNeeded();
	await page.getByRole("link", { name: "Interest", exact: true }).click();
	await expect(
		page.getByRole("link", { name: "Right Now", exact: true }),
	).toBeVisible();

	await nav.getByRole("link", { name: "Browse", exact: true }).click();
	const grid = page.locator('[data-slot="grid-cells"]');
	await grid.locator('a[href^="/profile/"]').first().click();
	await expect(
		page.getByRole("link", { name: "Message", exact: true }),
	).toBeVisible();
	await page.screenshot({ path: info.outputPath("profile.png") });

	await page.goto("/chat");
	await expect(
		page.getByRole("heading", { name: "Inbox", exact: true }),
	).toBeVisible();
	const search = page.getByRole("searchbox", {
		name: "Search conversations",
	});
	await expect(search).toBeVisible();
	const inboxFilters = page.locator(".inbox-filters");
	await expect(inboxFilters).toHaveCSS("flex-wrap", "nowrap");
	const position = page.getByRole("button", {
		name: "Position",
		exact: true,
	});
	await position.scrollIntoViewIfNeeded();
	await expect(position).toBeInViewport({ ratio: 1 });
	const inboxScroller = (await page
		.locator('[data-slot="conversations-scroller"]')
		.boundingBox())!;
	const inboxDock = (await nav.locator(".reference-tabs").boundingBox())!;
	expect(inboxScroller.y + inboxScroller.height).toBeLessThanOrEqual(
		inboxDock.y + 1,
	);
	await expect(
		page
			.locator('[data-slot="conversation-row"] [data-slot="item"]')
			.first(),
	).toHaveCSS("border-top-width", "0px");
	const row = page
		.locator('[data-slot="conversation-row"]')
		.filter({ has: page.locator('[data-slot="item-description"]') })
		.first();
	const preview = row.locator('[data-slot="item-description"]');
	const actions = row.locator('[data-slot="item-actions"]');
	await expect(preview).toBeVisible();
	await expect(actions).toBeVisible();
	const previewBox = (await preview.boundingBox())!;
	const actionsBox = (await actions.boundingBox())!;
	expect(previewBox.x + previewBox.width).toBeLessThanOrEqual(
		actionsBox.x + 1,
	);
	await search.fill("nothing-matches-this-test");
	await expect(
		page.getByText("No matching conversations in this inbox view."),
	).toBeVisible();
	await expect(search).toHaveAccessibleDescription(
		/^Searches loaded conversation names, latest previews, and saved message text on this device\. Searching \d+ conversations? in this inbox view\.$/,
	);
	await search.clear();
	await page.screenshot({ path: info.outputPath("inbox.png") });
});

test("iPhone profile opens a shared album from its existing chat", async ({
	page,
}, info) => {
	await installTauriShim(page, { platform: "ios" });
	await serveImages(page, CHAT_MEDIA_HOST);
	await page.goto("/profile/100001");
	const albums = page.getByRole("button", {
		name: "Private albums",
		exact: true,
	});
	await expect(albums).toHaveAttribute("aria-expanded", "false");
	await albums.click();
	const shared = page.getByRole("button", {
		name: "Open shared album 1",
		exact: true,
	});
	await expect(shared).toBeVisible();
	await expect(shared.locator("img")).toHaveCount(0);
	await shared.scrollIntoViewIfNeeded();
	await page.screenshot({
		path: info.outputPath("profile-shared-albums.png"),
	});
	await shared.click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await expect(page.getByText("1 / 3", { exact: true })).toBeVisible();
});
