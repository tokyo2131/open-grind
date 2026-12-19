import { expect, type Page, test } from "@playwright/test";

import { DEV_SERVER_URL } from "../playwright.config";
import { installTauriShim } from "./support/app";
import { seedPreferences } from "./support/app-data";
import { routeDemoThroughFaultHook } from "./support/demo-faults";

const THREAD = "/chat/100333:123456000";
const SAVED = "Backlog message 80";
const WRITE_COUNTER = "e2e:saved-chat-writes";
const ENTRIES = "e2e:saved-chat-rows";

async function installArchiveDemo(page: Page): Promise<void> {
	await installTauriShim(page, { platform: "ios" });
	await page.addInitScript(
		([writeCounter, entries]) => {
			Object.defineProperty(window, "isTauri", {
				configurable: true,
				value: true,
			});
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
			const fallback = native.invoke;
			const privacyCommands: string[] = [];
			native.invoke = (cmd, args, opts) => {
				if (
					cmd.startsWith("chat_archive_") &&
					sessionStorage.getItem("privacy-archive-seeded")
				) {
					privacyCommands.push(cmd);
					sessionStorage.setItem(
						"privacy-archive-commands",
						JSON.stringify(privacyCommands),
					);
				}
				if (cmd === "app_lock_status") {
					return {
						enabled: false,
						biometrics: false,
						biometricsAvailable: false,
					};
				}
				if (cmd === "chat_archive_consent") {
					return sessionStorage.getItem("saved-consent") === "yes";
				}
				if (cmd === "chat_archive_set_enabled") {
					const { enabled } = args as { enabled: boolean };
					sessionStorage.setItem(
						"saved-consent",
						enabled ? "yes" : "no",
					);
					if (!enabled) {
						for (const key of Object.keys(sessionStorage)) {
							if (
								key === entries ||
								key.startsWith(entries + ":")
							)
								sessionStorage.removeItem(key);
						}
					}
					return null;
				}
				const rowsKey = (ticket: string) => {
					const conversation = ticket.replace(/^demo-ticket:/, "");
					return conversation === "100333:123456000"
						? entries
						: `${entries}:${conversation}`;
				};
				if (cmd === "chat_archive_open_thread") {
					if (sessionStorage.getItem("saved-consent") !== "yes")
						throw Error("not opted in");
					const { conversationId } = args as {
						conversationId: string;
					};
					return `demo-ticket:${conversationId}`;
				}
				if (cmd === "chat_archive_close_thread") return null;
				if (cmd === "chat_archive_replace_thread") {
					const { rows, ticket, visible } = args as {
						rows: unknown[];
						ticket: string;
						visible: boolean;
					};
					if (visible)
						sessionStorage.setItem(
							rowsKey(ticket),
							JSON.stringify(rows),
						);
					else sessionStorage.removeItem(rowsKey(ticket));
					sessionStorage.setItem(
						writeCounter,
						String(
							Number(sessionStorage.getItem(writeCounter) ?? 0) +
								1,
						),
					);
					return null;
				}
				if (cmd === "chat_archive_read_thread") {
					const { ticket } = args as { ticket: string };
					const rows: unknown = JSON.parse(
						sessionStorage.getItem(rowsKey(ticket)) ?? "[]",
					);
					return Array.isArray(rows)
						? [
								...rows,
								{
									messageId: "missing",
									text: "Unverified archive-only text",
									timestamp: 1,
								},
							]
						: [];
				}
				return fallback(cmd, args, opts);
			};
		},
		[WRITE_COUNTER, ENTRIES] as const,
	);
}

test("saved chat texts are opt-in, verify current messages, and erase only after confirmation", async ({
	page,
}) => {
	await page.clock.setFixedTime(new Date("2026-12-15T12:00:00Z"));
	await installArchiveDemo(page);
	await seedPreferences(page, { preferences: {} });
	await page.goto(THREAD);
	await page.getByRole("button", { name: "Saved texts" }).click();
	const dialog = page.getByRole("dialog", { name: "Saved texts" });
	const enable = dialog.getByRole("button", {
		name: "Enable on this iPhone",
	});
	await expect(enable).toBeVisible();
	expect(
		await page.evaluate(
			(key) => sessionStorage.getItem(key),
			WRITE_COUNTER,
		),
	).toBeNull();
	await dialog.getByRole("button", { name: "Close", exact: true }).click();
	expect(
		await page.evaluate(() => sessionStorage.getItem("saved-consent")),
	).toBeNull();
	await page.getByRole("button", { name: "Saved texts" }).click();
	await enable.click();
	await dialog.getByRole("button", { name: "Save loaded texts" }).click();
	await expect(
		dialog.getByText("Saved texts for this chat were updated."),
	).toBeVisible();

	await page.reload();
	await page.getByRole("button", { name: "Saved texts" }).click();
	const query = dialog.getByRole("searchbox", { name: "Search saved texts" });
	const find = dialog.getByRole("button", { name: "Find saved texts" });
	await query.fill(SAVED);
	await find.click();
	await expect(dialog.getByText(SAVED, { exact: true })).toBeVisible();
	await query.fill("Unverified archive-only text");
	await find.click();
	await expect(
		dialog.getByText("No saved texts still match this chat."),
	).toBeVisible();
	await expect(
		dialog.getByText("Unverified archive-only text", { exact: true }),
	).toHaveCount(0);

	const erase = dialog.getByRole("button", { name: "Turn off and erase" });
	await erase.click();
	await dialog.getByRole("button", { name: "Cancel" }).click();
	expect(
		await page.evaluate((key) => sessionStorage.getItem(key), ENTRIES),
	).not.toBeNull();
	await erase.click();
	await erase.click();
	await expect(enable).toBeVisible();
	expect(
		await page.evaluate((key) => sessionStorage.getItem(key), ENTRIES),
	).toBeNull();
});

test("older texts can be saved and found after loading them in the same chat", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await page.setViewportSize({ width: 360, height: 640 });
	await page.clock.setFixedTime(new Date("2026-12-15T12:00:00Z"));
	await installArchiveDemo(page);
	await seedPreferences(page, { preferences: {} });
	await page.addInitScript(() => {
		type Hold = {
			__holdSavedLookup?: boolean;
			__releaseSavedLookup?: () => void;
		};
		const hold = window as unknown as Hold;
		Object.assign(window, {
			__demoFault: ({ path }: { path: string }) => {
				if (
					!hold.__holdSavedLookup ||
					path !==
						"/v4/chat/conversation/100333:123456000/message-by-id"
				)
					return;
				hold.__holdSavedLookup = false;
				return new Promise<void>((resolve) => {
					hold.__releaseSavedLookup = resolve;
				});
			},
		});
	});
	await routeDemoThroughFaultHook(page);
	await page.goto(DEV_SERVER_URL + THREAD);
	const older = "Backlog message 1";
	const scroller = page.locator('[data-slot="messages-scroller"]');
	await expect(scroller.getByText(SAVED, { exact: true })).toBeVisible();
	await expect(scroller.getByText(older, { exact: true })).toHaveCount(0);

	await expect
		.poll(
			async () => {
				await scroller.evaluate((element) => {
					element.scrollTop = 0;
				});
				return scroller.getByText(older, { exact: true }).count();
			},
			{ timeout: 30_000 },
		)
		.toBe(1);

	await page.getByRole("button", { name: "Saved texts" }).click();
	const dialog = page.getByRole("dialog", { name: "Saved texts" });
	await dialog.getByRole("button", { name: "Enable on this iPhone" }).click();
	await dialog.getByRole("button", { name: "Save loaded texts" }).click();
	await expect(
		dialog.getByText("Saved texts for this chat were updated."),
	).toBeVisible();

	await dialog
		.getByRole("searchbox", { name: "Search saved texts" })
		.fill(older);
	await dialog.getByRole("button", { name: "Find saved texts" }).click();
	await expect(dialog.getByText(older, { exact: true })).toBeVisible();

	await page.reload();
	await expect(scroller.getByText(SAVED, { exact: true })).toBeVisible();
	await expect(scroller.getByText(older, { exact: true })).toHaveCount(0);
	await page.getByRole("button", { name: "Saved texts" }).click();
	// Search uses the encrypted copy and exact server verification without
	// paging the older text into the visible chat.
	await dialog
		.getByRole("searchbox", { name: "Search saved texts" })
		.fill(older);
	await dialog.getByRole("button", { name: "Find saved texts" }).click();
	await expect(dialog.getByText(older, { exact: true })).toBeVisible();
	await expect(scroller.getByText(older, { exact: true })).toHaveCount(0);
	const loadEarlier = dialog.getByRole("button", {
		name: "Load earlier messages",
	});
	await expect(loadEarlier).toBeVisible();
	await loadEarlier.focus();
	await loadEarlier.press("Enter");
	await expect(dialog.getByText("Earlier messages loaded.")).toBeVisible();
	await expect(loadEarlier).toBeFocused();
	await expect
		.poll(
			async () => {
				if (await scroller.getByText(older, { exact: true }).count())
					return 1;
				await loadEarlier.click();
				await expect(
					dialog.getByText("Earlier messages loaded."),
				).toBeVisible();
				return scroller.getByText(older, { exact: true }).count();
			},
			{ timeout: 30_000, intervals: [0, 30, 50, 100] },
		)
		.toBe(1);
	expect(
		await page.evaluate(
			(key) => sessionStorage.getItem(key),
			WRITE_COUNTER,
		),
	).toBe("1");

	await dialog
		.getByRole("searchbox", { name: "Search saved texts" })
		.fill(older);
	await dialog.getByRole("button", { name: "Find saved texts" }).click();
	await expect(dialog.getByText(older, { exact: true })).toBeVisible();

	// A delayed recheck cannot restore the view after the page is hidden.
	await page.evaluate(() => {
		Object.assign(window, { __holdSavedLookup: true });
	});
	await dialog.getByRole("button", { name: "Find saved texts" }).click();
	await page.waitForFunction(() =>
		Reflect.has(window, "__releaseSavedLookup"),
	);
	await page.evaluate(() => {
		window.dispatchEvent(new Event("pagehide"));
	});
	await expect(dialog).toBeHidden();
	await page.evaluate(() => {
		const finish = Reflect.get(
			window,
			"__releaseSavedLookup",
		) as () => void;
		finish();
	});
	await page.getByRole("button", { name: "Saved texts" }).click();
	await expect(
		dialog.getByRole("searchbox", { name: "Search saved texts" }),
	).toHaveValue("");
	await expect(dialog.getByText(older, { exact: true })).toHaveCount(0);
});

test("a locally hidden thread does not expose the saved-text controls", async ({
	page,
}) => {
	await installArchiveDemo(page);
	await seedPreferences(page, {
		preferences: {
			hiddenInbox: {
				profileId: 123456000,
				entries: [{ id: "100333:123456000", name: "Hidden" }],
			},
		},
	});
	await page.goto(THREAD);
	await expect(
		page.getByRole("button", { name: "Search messages" }),
	).toBeVisible();
	await expect(page.getByRole("button", { name: "Saved texts" })).toHaveCount(
		0,
	);
});

test("App Privacy can erase local copies without opening or changing any chat", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 690 });
	await page.route("https://**/*", (route) => route.abort());
	await installArchiveDemo(page);
	await seedPreferences(page, { preferences: { onboardingComplete: true } });
	await page.addInitScript((entries) => {
		if (sessionStorage.getItem("privacy-archive-seeded")) return;
		sessionStorage.setItem("privacy-archive-seeded", "yes");
		sessionStorage.setItem("saved-consent", "yes");
		sessionStorage.setItem(
			entries,
			JSON.stringify([
				{
					messageId: "demo",
					text: "Fictional private archive row",
					timestamp: 1,
				},
			]),
		);
	}, ENTRIES);

	await page.goto("/settings/app/privacy");
	const section = page.getByRole("region", {
		name: "Saved texts on this iPhone",
	});
	const start = section.getByRole("button", { name: "Turn off and erase" });
	await expect(start).toBeVisible();
	await start.click();
	const cancel = section.getByRole("button", { name: "Cancel", exact: true });
	await expect(cancel).toBeFocused();
	await cancel.click();
	await expect(start).toBeFocused();
	expect(
		await page.evaluate(
			(entries) => sessionStorage.getItem(entries),
			ENTRIES,
		),
	).not.toBeNull();
	await start.click();
	await section.getByRole("button", { name: "Erase saved texts" }).click();
	await expect(section.getByRole("status")).toHaveText(
		"Saved texts erased on this iPhone.",
	);
	await expect(section.getByRole("status")).toBeFocused();
	expect(
		await page.evaluate(
			(entries) => sessionStorage.getItem(entries),
			ENTRIES,
		),
	).toBeNull();
	const commands = await page.evaluate(
		() =>
			JSON.parse(
				sessionStorage.getItem("privacy-archive-commands") ?? "[]",
			) as string[],
	);
	expect(
		commands.filter((command) => command !== "chat_archive_consent"),
	).toEqual(["chat_archive_set_enabled"]);
	await expect(page.getByText("Fictional private archive row")).toHaveCount(
		0,
	);

	await page.reload();
	await expect(section.getByRole("status")).toHaveText(
		"Saved texts are off for this account.",
	);
});

test("erasing saved texts from one chat keeps the archive enabled and other copies intact", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 640 });
	await page.route("https://**/*", (route) => route.abort());
	await page.clock.setFixedTime(new Date("2026-12-15T12:00:00Z"));
	await installArchiveDemo(page);
	await seedPreferences(page, { preferences: {} });
	await page.goto(THREAD);
	await page.getByRole("button", { name: "Saved texts" }).click();
	const dialog = page.getByRole("dialog", { name: "Saved texts" });
	await dialog.getByRole("button", { name: "Enable on this iPhone" }).click();
	await dialog.getByRole("button", { name: "Save loaded texts" }).click();
	await expect(
		dialog.getByText("Saved texts for this chat were updated."),
	).toBeVisible();
	await page.evaluate(
		(key) =>
			sessionStorage.setItem(
				key + ":100334:123456000",
				"Fictional separate thread copy",
			),
		ENTRIES,
	);

	const start = dialog.getByRole("button", {
		name: "Erase only this chat’s saved texts",
		exact: true,
	});
	await start.click();
	const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
	await expect(cancel).toBeFocused();
	await cancel.click();
	await expect(start).toBeFocused();
	expect(
		await page.evaluate(
			(entries) => sessionStorage.getItem(entries),
			ENTRIES,
		),
	).not.toBeNull();
	await start.click();
	await dialog
		.getByRole("button", {
			name: "Erase this chat’s saved texts",
			exact: true,
		})
		.click();
	await expect(
		dialog.getByText("Saved copies for this chat were erased."),
	).toBeVisible();
	await expect(
		dialog.getByRole("button", { name: "Save loaded texts" }),
	).toBeVisible();
	expect(
		await page.evaluate(
			(entries) => sessionStorage.getItem(entries),
			ENTRIES,
		),
	).toBeNull();
	expect(
		await page.evaluate(
			(key) => sessionStorage.getItem(key + ":100334:123456000"),
			ENTRIES,
		),
	).toBe("Fictional separate thread copy");
	expect(
		await page.evaluate(() => sessionStorage.getItem("saved-consent")),
	).toBe("yes");
});

test("adding loaded texts retains an older verified copy without loading it again", async ({
	page,
}) => {
	await page.clock.setFixedTime(new Date("2026-12-15T12:00:00Z"));
	await installArchiveDemo(page);
	await seedPreferences(page, { preferences: {} });
	await page.goto(THREAD);
	const older = "Backlog message 1";
	const scroller = page.locator('[data-slot="messages-scroller"]');
	const open = page.getByRole("button", { name: "Saved texts", exact: true });
	const dialog = page.getByRole("dialog", { name: "Saved texts" });
	const load = dialog.getByRole("button", { name: "Load earlier messages" });
	const saved = dialog.getByText("Saved texts for this chat were updated.");
	await expect(scroller.getByText(SAVED, { exact: true })).toBeVisible();
	await open.click();
	await dialog.getByRole("button", { name: "Enable on this iPhone" }).click();
	await expect
		.poll(
			async () => {
				if (await scroller.getByText(older, { exact: true }).count())
					return 1;
				await load.click();
				await expect(
					dialog.getByText("Earlier messages loaded."),
				).toBeVisible();
				return scroller.getByText(older, { exact: true }).count();
			},
			{ timeout: 30_000 },
		)
		.toBe(1);
	await dialog.getByRole("button", { name: "Save loaded texts" }).click();
	await expect(saved).toBeVisible();
	await page.reload();
	await expect(scroller.getByText(SAVED, { exact: true })).toBeVisible();
	await expect(scroller.getByText(older, { exact: true })).toHaveCount(0);
	await open.click();
	await dialog.getByRole("button", { name: "Add loaded texts" }).click();
	await expect(saved).toBeVisible();
	expect(
		await page.evaluate((key) => {
			const rows = JSON.parse(sessionStorage.getItem(key) ?? "[]") as {
				text: string;
			}[];
			return rows.map(({ text }) => text);
		}, ENTRIES),
	).toEqual(expect.arrayContaining([older, SAVED]));
	await expect(scroller.getByText(older, { exact: true })).toHaveCount(0);
	await dialog
		.getByRole("searchbox", { name: "Search saved texts" })
		.fill(older);
	await dialog.getByRole("button", { name: "Find saved texts" }).click();
	await expect(scroller.getByText(older, { exact: true })).toHaveCount(0);
	await dialog
		.getByRole("button", { name: `Show in chat: ${older}`, exact: true })
		.click();
	await expect(dialog).toBeHidden();
	await expect(scroller.getByText(older, { exact: true })).toBeInViewport();
	await expect(
		scroller
			.getByRole("article")
			.filter({ has: page.getByText(older, { exact: true }) }),
	).toBeFocused();
});

test("saves recent texts across Inbox and searches the same encrypted archive", async ({
	page,
}) => {
	await page.clock.setFixedTime(new Date("2026-12-15T12:00:00Z"));
	await installArchiveDemo(page);
	await seedPreferences(page, { preferences: { onboardingComplete: true } });
	await page.goto(THREAD);
	await page
		.getByRole("button", { name: "Saved texts", exact: true })
		.click();
	const saved = page.getByRole("dialog", { name: "Saved texts" });
	await saved.getByRole("button", { name: "Enable on this iPhone" }).click();
	await saved.getByRole("button", { name: "Close", exact: true }).click();
	await page.goto("/chat");
	await page
		.getByRole("button", { name: "Search chat history", exact: true })
		.click();
	const dialog = page.getByRole("dialog", { name: "Search chat history" });
	await dialog
		.getByRole("button", { name: "Save recent texts across Inbox" })
		.click();
	await dialog.getByRole("button", { name: "Confirm save" }).click();
	await expect(
		dialog.getByText(/chats? updated in saved history/),
	).toBeVisible({ timeout: 30000 });
	expect(
		await page.evaluate(
			(key) => Number(sessionStorage.getItem(key) ?? 0),
			WRITE_COUNTER,
		),
	).toBeGreaterThan(0);
	await dialog.getByLabel("Search scope").selectOption("saved");
	await dialog
		.getByRole("searchbox", { name: "Search message text" })
		.fill("Hello");
	await dialog
		.getByRole("button", { name: "Search history", exact: true })
		.click();
	await expect(
		dialog
			.getByRole("list", { name: "Verified search results" })
			.getByText("Hello — consectetur adipiscing elit.", { exact: true }),
	).toBeVisible({ timeout: 30000 });
});
