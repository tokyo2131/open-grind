import { expect, test } from "@playwright/test";

import { FIRST_ROUTE_COMPILE_MS } from "./support/app";
import { openInbox, rows } from "./support/chat-stack";

test("Inbox Requests shows first-contact chats and keeps replied chats in Chats", async ({
	page,
}) => {
	await openInbox(page, { platform: "ios" });
	await expect(page.getByRole("tab", { name: "Chats" })).toBeVisible();
	await expect(page.getByRole("tab", { name: "Requests" })).toBeVisible();

	const chats = rows(page);
	await expect(chats.filter({ hasText: "James" })).toHaveCount(1);
	await expect(chats.filter({ hasText: "MARCUS" })).toHaveCount(0);

	await page.getByRole("tab", { name: "Requests" }).click();
	await expect(page.getByRole("tab", { name: "Requests" })).toHaveAttribute(
		"aria-selected",
		"true",
	);
	const requests = rows(page);
	await expect(requests.filter({ hasText: "MARCUS" })).toHaveCount(1, {
		timeout: FIRST_ROUTE_COMPILE_MS,
	});
	await expect(requests.filter({ hasText: "James" })).toHaveCount(0);
	await expect(
		page.getByText("No message requests in this inbox view."),
	).toHaveCount(0);

	await page.getByRole("tab", { name: "Chats" }).click();
	await expect(rows(page).filter({ hasText: "James" })).toHaveCount(1);
	await expect(rows(page).filter({ hasText: "MARCUS" })).toHaveCount(0);
});
