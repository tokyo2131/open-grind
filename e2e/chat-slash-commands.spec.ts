import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import {
	DEMO_CONVERSATION,
	FIRST_ROUTE_COMPILE_MS,
	installTauriShim,
} from "./support/app";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 390, height: 844 } });

test("chat shortcuts stay local and deletion is explicit and cancellable", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await page.goto(DEMO_CONVERSATION);
	const composer = page.locator('[data-slot="message-composer"]');
	const draft = composer.locator("textarea");
	await expect(draft).toBeEnabled({ timeout: FIRST_ROUTE_COMPILE_MS });

	await draft.fill("/i");
	await draft.press("ArrowDown");
	const id = composer.getByRole("button", { name: "Show profile ID" });
	await expect(id).toBeFocused();
	await id.press("Enter");
	await expect(
		composer.getByRole("status").filter({ hasText: "Profile ID: 100001" }),
	).toBeVisible();
	await expect(draft).toBeEmpty();

	await draft.fill("/clear");
	await composer
		.getByRole("button", { name: "Delete this chat for me" })
		.tap();
	const confirm = page.getByRole("alertdialog");
	await expect(confirm).toBeVisible();
	await confirm.getByRole("button", { name: "Cancel" }).tap();
	await expect(confirm).toHaveCount(0);
	await expect(page).toHaveURL((url) => url.pathname === DEMO_CONVERSATION);
	await expect(draft).toBeFocused();

	await draft.fill("/clear");
	await composer
		.getByRole("button", { name: "Delete this chat for me" })
		.tap();
	await confirm.getByRole("button", { name: "Delete", exact: true }).tap();
	await expect(page).toHaveURL((url) => url.pathname === "/chat");
	await expect(page.locator(`a[href="${DEMO_CONVERSATION}"]`)).toHaveCount(0);
});
