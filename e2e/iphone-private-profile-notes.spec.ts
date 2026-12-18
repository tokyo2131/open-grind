import { expect, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim } from "./support/app";
import { routeDemoThroughFaultHook } from "./support/demo-faults";
import { serveDemoImages } from "./support/media";

test.use({ baseURL: DEV_SERVER_URL, viewport: { width: 360, height: 640 } });

test("iPhone notes save normally and discard a pending edit at account reset", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await installTauriShim(page, { platform: "ios" });
	await serveDemoImages(page.context());
	await page.addInitScript(() => {
		Object.assign(window, {
			__TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
			__demoFault: ({
				path,
				method,
				body,
			}: {
				path: string;
				method: string;
				body: { notes?: string } | undefined;
			}) => {
				if (
					path !== "/v1/favorites/notes/100001" ||
					method !== "PUT" ||
					body?.notes !== "Synthetic pending edit"
				)
					return;
				return new Promise((resolve) => {
					Object.assign(window, {
						__completeNoteWrite: () =>
							resolve({ status: 204, body: null }),
					});
				});
			},
		});
	});
	await routeDemoThroughFaultHook(page);
	await page.goto("/profile/100001");

	await page.getByRole("button", { name: "Add note", exact: true }).click();
	const dialog = page.getByRole("dialog", { name: "Note", exact: true });
	const note = dialog.locator("textarea");
	const save = dialog.getByRole("button", { name: "Save", exact: true });
	await note.fill("Synthetic confirmed note");
	await save.click();
	await expect(dialog).toBeHidden();
	const confirmed = page.getByRole("button", {
		name: "Synthetic confirmed note",
		exact: true,
	});
	await expect(confirmed).toBeVisible();

	await confirmed.click();
	await expect(note).toHaveValue("Synthetic confirmed note");
	await note.fill("Synthetic pending edit");
	await save.click();
	const completion = "__completeNoteWrite";
	await page.waitForFunction((name) => Reflect.has(window, name), completion);

	await page.evaluate(async () => {
		// Exercise the same reset used by sign-out without opening an account.
		const module = "/src/lib/api/account-caches.ts";
		const { clearAccountCaches } = await import(module);
		clearAccountCaches();
	});
	await expect(dialog).toBeHidden();

	const result = await page.evaluate(async (name) => {
		const finish = Reflect.get(window, name) as () => void;
		finish();
		// Let the held response and editor continuation settle before reading.
		await new Promise(requestAnimationFrame);
		const module = "/src/lib/api/users/favorites.ts";
		const { getFavoriteNote } = await import(module);
		return getFavoriteNote({ profileId: 100001 }) as Promise<{
			notes: string;
			phoneNumber: string;
		}>;
	}, completion);
	expect(result).toEqual({
		notes: "Synthetic confirmed note",
		phoneNumber: "",
	});
	await expect(
		page.getByRole("button", {
			name: "Synthetic pending edit",
			exact: true,
		}),
	).toHaveCount(0);
});
