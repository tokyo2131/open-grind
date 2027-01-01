import { expect, type Page, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim } from "./support/app";

test.use({ baseURL: DEV_SERVER_URL });

const JAMES = "100001:123456000";

async function installSavedArchive(page: Page, consent: boolean) {
	await installTauriShim(page, { platform: "ios" });
	await page.addInitScript(
		({ consent, conversationId }) => {
			sessionStorage.setItem("saved-consent", consent ? "yes" : "no");
			const native = (
				window as unknown as {
					__TAURI_INTERNALS__: {
						invoke: (
							cmd: string,
							args?: unknown,
							opts?: unknown,
						) => unknown;
					};
				}
			).__TAURI_INTERNALS__;
			const fallback = native.invoke.bind(native);
			native.invoke = (cmd, args, opts) => {
				if (cmd === "chat_archive_consent")
					return sessionStorage.getItem("saved-consent") === "yes";
				if (cmd === "chat_archive_open_thread") {
					if (sessionStorage.getItem("saved-consent") !== "yes")
						throw Error("not opted in");
					const opened = args as { conversationId: string };
					return `demo-ticket:${opened.conversationId}`;
				}
				if (cmd === "chat_archive_close_thread") return null;
				if (cmd === "chat_archive_read_thread") {
					const { ticket } = args as { ticket: string };
					if (ticket !== `demo-ticket:${conversationId}`) return [];
					return [
						{
							messageId: "saved-orchid",
							text: "orchid night",
							timestamp: 1,
						},
					];
				}
				return fallback(cmd, args, opts);
			};
		},
		{ consent, conversationId: JAMES },
	);
}

test("Inbox search labels a saved-message hit and stays off without consent", async ({
	page,
}) => {
	test.setTimeout(90_000);
	await installSavedArchive(page, false);
	await page.goto("/chat");
	await page
		.getByRole("heading", { name: "Inbox" })
		.waitFor({ timeout: 60_000 });
	const search = page.getByRole("searchbox", {
		name: "Search conversations",
	});
	await search.fill("orchid");
	await expect(page.getByText("No matching conversations")).toBeVisible();
	await expect(page.locator('[data-slot="saved-message-label"]')).toHaveCount(
		0,
	);

	await installSavedArchive(page, true);
	await page.reload();
	await page
		.getByRole("heading", { name: "Inbox" })
		.waitFor({ timeout: 60_000 });
	await page
		.getByRole("searchbox", { name: "Search conversations" })
		.fill("orchid");
	const row = page.locator(`[data-conversation-id="${JAMES}"]`);
	await expect(row).toBeVisible();
	await expect(row.locator('[data-slot="saved-message-label"]')).toHaveText(
		"Saved message",
	);
	await expect(page.getByText(/full server|all messages/i)).toHaveCount(0);
	await page.screenshot({
		path: "/opt/cursor/artifacts/inbox-saved-message-label.png",
	});
});
