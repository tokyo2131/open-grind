import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import {
	base,
	openInbox,
	openRow,
	row,
	rows,
	sheet,
} from "./support/chat-stack";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { serveDemoImages } from "./support/media";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 390, height: 700 } });

test("a partially refused inbox delete leaves the failed chat in Forward history", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await serveDemoImages(page.context());
	await page.addInitScript(() => {
		Object.assign(window, {
			__TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
			__demoFault: ({
				path,
				method,
			}: {
				path: string;
				method: string;
			}) => {
				const refused = sessionStorage.getItem("fixture-refused-chat");
				if (
					method === "DELETE" &&
					path ===
						`/v4${refused?.replace("/chat/", "/chat/conversation/")}`
				)
					return {
						status: 403,
						body: { message: "Synthetic refusal" },
					};
			},
		});
	});
	await routeDemoThroughFaultHook(page);
	await openInbox(page, { platform: "ios" });
	const refused = await openRow(page, { nth: 1 });
	await page.evaluate(
		(href) => sessionStorage.setItem("fixture-refused-chat", href),
		refused,
	);
	await page.goBack();
	await expect(page).toHaveURL(/\/chat$/);
	// History can update while the outgoing sheet still covers the Inbox.
	await expect(sheet(page)).toHaveCount(0);
	await expect(base(page)).not.toHaveAttribute("inert", "");

	const accepted = (await rows(page).nth(2).getAttribute("href"))!;
	const refusedRow = row(page, { href: refused });
	await refusedRow.focus();
	await expect(refusedRow).toBeFocused();
	await page.keyboard.press("ContextMenu");
	await expect(
		page.getByRole("button", { name: "Exit selection" }),
	).toBeVisible();

	const selectionToggle = '[data-slot="profile-item-selection-toggle"]';
	const refusedToggle = page.locator(
		`[data-conversation-id="${refused.slice("/chat/".length)}"] ${selectionToggle}`,
	);
	await expect(refusedToggle).toBeFocused();
	await expect(refusedToggle).toHaveAttribute("aria-pressed", "true");

	const other = page
		.locator('[data-slot="conversation-row"]')
		.filter({ has: page.locator(`a[href="${accepted}"]`) });
	await other.locator(selectionToggle).click();
	await page.getByRole("button", { name: "Delete selected" }).click();
	const confirmation = page.getByRole("alertdialog", {
		name: "Delete 2 conversations?",
	});
	await expect(confirmation).toBeVisible();
	await confirmation
		.getByRole("button", { name: "Delete", exact: true })
		.click();

	await expect(
		page.getByText("Couldn’t delete conversation", { exact: true }),
	).toBeVisible();
	await expect(refusedRow).toBeVisible();
	await expect(row(page, { href: accepted })).toHaveCount(0);

	await page.goForward();
	await expect(page).toHaveURL(new RegExp(`${refused}$`));
});
