import { expect, test } from "@playwright/test";

import { DEMO_CONVERSATION, installTauriShim } from "./support/app";

test("a slash action opens real attachments without sending or retaining the command text", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await page.goto(DEMO_CONVERSATION);
	const input = page.locator('[data-slot="message-composer"] textarea');
	const messages = page.locator('[data-slot="message"]');
	await expect(messages.first()).toBeVisible();
	const count = await messages.count();
	await input.fill("/att");

	const commands = page.getByRole("group", { name: "Chat commands" });
	await commands.getByRole("button", { name: "Open attachments" }).click();

	await expect(
		page.getByRole("dialog", { name: "Add to chat" }),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Photo Library", exact: true }),
	).toBeVisible();
	await expect(commands).toHaveCount(0);
	await expect(input).toHaveValue("");
	await expect(messages).toHaveCount(count);
});
