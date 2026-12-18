import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { AVATAR_HOST, CHAT_MEDIA_HOST, serveImages } from "./support/media";

test("iPhone-sized chat search keeps the keyboard in the field and restores focus on close", async ({
	page,
}) => {
	await serveImages(page, CHAT_MEDIA_HOST);
	await serveImages(page, AVATAR_HOST);
	await installTauriShim(page, { platform: "ios" });
	await page.goto("/chat/100333:123456000");

	const toggle = page.getByRole("button", { name: "Search messages" });
	await toggle.click();
	const query = page.getByRole("searchbox", {
		name: "Search this conversation",
	});
	await expect(query).toBeFocused();
	await query.pressSequentially("Backlog message 80", { delay: 15 });
	await expect(query).toHaveValue("Backlog message 80");
	await expect(page.getByText("1 of 1", { exact: true })).toBeVisible();
	await expect(query).toBeFocused();

	await query.press("Escape");
	await expect(query).toHaveCount(0);
	await expect(toggle).toBeFocused();
	await expect(page).toHaveURL(/\/chat\/100333:123456000$/);
});
