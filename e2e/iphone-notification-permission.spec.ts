import { expect, test } from "@playwright/test";

import { installTauriShim } from "./support/app";
import { seedPreferences } from "./support/app-data";
import {
	installGeolocationShim,
	setPageVisibility,
} from "./support/geolocation";

test("iPhone permission and relay enrolment remain separate after returning from Settings", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await installGeolocationShim(page);
	await seedPreferences(page, {
		preferences: { onboardingComplete: true, notificationsEnabled: true },
	});
	await page.addInitScript(() => {
		const state = window as unknown as {
			__permissionGranted: boolean;
			__permissionCommands: string[];
			__TAURI_INTERNALS__: {
				invoke: (
					command: string,
					args?: unknown,
					options?: unknown,
				) => Promise<unknown>;
			};
		};
		state.__permissionGranted = true;
		state.__permissionCommands = [];
		const native = state.__TAURI_INTERNALS__;
		const invoke = native.invoke;
		native.invoke = async (command, args, options) => {
			state.__permissionCommands.push(command);
			switch (command) {
				case "app_lock_status":
					return {
						enabled: false,
						biometrics: false,
						biometricsAvailable: false,
					};
				case "push_ios_delivery":
					return "direct";
				case "push_notification_permission":
					return {
						granted: state.__permissionGranted,
						state: state.__permissionGranted ? "granted" : "denied",
					};
				case "push_shown_conversations":
					return [];
				case "push_delivered_notification_count":
					return 0;
				case "push_mode":
					return "fast";
				case "push_fast_source":
					return "relay";
				case "push_server":
					return {
						host: "relay.example.net",
						official: false,
						privacyPolicy: "https://relay.example.net/privacy",
					};
				case "push_relay_status":
				case "push_relay_maintain":
					return { paired: true, broken: null, stopped: null };
				default:
					return invoke(command, args, options);
			}
		};
	});
	await page.goto("/settings/app/notifications");
	await expect(page.getByText("Allowed in iPhone Settings.")).toBeVisible();
	await expect(
		page.getByText("This does not confirm that messages arrive."),
	).toBeVisible();
	await expect(
		page.getByText(
			"No notification is showing on this iPhone, so delivery is not confirmed.",
		),
	).toBeVisible();
	await expect(
		page.getByText(
			/Enrolled with the relay.*not that a notification arrived/,
		),
	).toBeVisible();

	await setPageVisibility(page, "hidden");
	await page.evaluate(() => {
		(
			window as unknown as { __permissionGranted: boolean }
		).__permissionGranted = false;
	});
	await setPageVisibility(page, "visible");
	await expect(page.getByText("Blocked in iPhone Settings.")).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Open notification settings" }),
	).toBeVisible();
	expect(
		await page.evaluate(() =>
			(
				window as unknown as { __permissionCommands: string[] }
			).__permissionCommands.some((command) =>
				[
					"push_relay_register",
					"push_request_notification_permission",
					"push_token",
				].includes(command),
			),
		),
	).toBe(false);
});

test("a rejected iPhone delivery probe can be retried without enabling notifications", async ({
	page,
}) => {
	await installTauriShim(page, { platform: "ios" });
	await seedPreferences(page, {
		preferences: { onboardingComplete: true, notificationsEnabled: false },
	});
	await page.addInitScript(() => {
		const state = window as unknown as {
			__deliveryCommands: string[];
			__TAURI_INTERNALS__: {
				invoke: (
					command: string,
					args?: unknown,
					options?: unknown,
				) => Promise<unknown>;
			};
		};
		state.__deliveryCommands = [];
		let probes = 0;
		const native = state.__TAURI_INTERNALS__;
		const invoke = native.invoke;
		native.invoke = async (command, args, options) => {
			state.__deliveryCommands.push(command);
			switch (command) {
				case "push_ios_delivery":
					if (++probes === 1) throw new Error("Bridge not ready");
					return "direct";
				case "push_notification_permission":
					return { granted: false, state: "prompt" };
				case "push_delivered_notification_count":
					return 0;
				case "push_mode":
					return "slow";
				default:
					return invoke(command, args, options);
			}
		};
	});

	await page.goto("/settings/app/notifications");
	await expect(
		page.getByText("Couldn’t read notification support on this iPhone."),
	).toBeVisible();
	await expect(page.getByText(/Notifications aren’t supported/)).toHaveCount(
		0,
	);
	await page
		.getByRole("button", { name: "Retry notification status" })
		.click();
	await expect(
		page.getByText("iPhone notification permission"),
	).toBeVisible();
	await expect(
		page.getByRole("switch", { name: "Enable notifications" }),
	).not.toBeChecked();
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(
						window as unknown as { __deliveryCommands: string[] }
					).__deliveryCommands.filter(
						(command) => command === "push_watch",
					).length,
			),
		)
		.toBe(1);
	const commands = await page.evaluate(
		() =>
			(window as unknown as { __deliveryCommands: string[] })
				.__deliveryCommands,
	);
	expect(
		commands.filter((command) => command === "push_ios_delivery"),
	).toHaveLength(2);
	expect(commands).not.toContain("push_helper_state");
	expect(commands).not.toContain("push_request_notification_permission");
	expect(commands).not.toContain("push_relay_register");
	expect(commands).not.toContain("push_token");
});

test("stalled iPhone permission reads do not block recovery or imply opt-in", async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 667 });
	await installTauriShim(page, { platform: "ios" });
	await installGeolocationShim(page);
	await seedPreferences(page, {
		preferences: { onboardingComplete: true, notificationsEnabled: false },
	});
	await page.addInitScript(() => {
		const state = window as unknown as {
			__completePermissionReads: Array<() => void>;
			__allowPermissionRead: boolean;
			__permissionRecoveryCommands: string[];
			__TAURI_INTERNALS__: {
				invoke: (
					command: string,
					args?: unknown,
					options?: unknown,
				) => Promise<unknown>;
			};
		};
		state.__permissionRecoveryCommands = [];
		state.__completePermissionReads = [];
		const native = state.__TAURI_INTERNALS__;
		const invoke = native.invoke;
		native.invoke = async (command, args, options) => {
			state.__permissionRecoveryCommands.push(command);
			switch (command) {
				case "push_ios_delivery":
					return "direct";
				case "push_mode":
					return "slow";
				case "push_request_notification_permission":
					return { granted: false, state: "denied" };
				case "push_notification_permission":
					if (state.__allowPermissionRead)
						return { granted: true, state: "granted" };
					return new Promise((resolve) => {
						state.__completePermissionReads.push(() =>
							resolve({ granted: false, state: "denied" }),
						);
					});
				case "push_delivered_notification_count":
					return 0;
				default:
					return invoke(command, args, options);
			}
		};
	});

	await page.goto("/settings/app/notifications");
	const retry = page.getByRole("button", {
		name: "Retry notification status",
	});
	await expect(retry).toBeEnabled();
	await expect(
		page.getByText("iPhone permission not verified yet."),
	).toBeVisible();
	await page.evaluate(() => {
		Object.assign(window, { __allowPermissionRead: true });
	});
	await retry.click();
	await expect(page.getByText("Allowed in iPhone Settings.")).toBeVisible();
	await page.evaluate(() => {
		const { __completePermissionReads } = window as unknown as {
			__completePermissionReads: Array<() => void>;
		};
		for (const complete of __completePermissionReads) complete();
	});
	await expect(page.getByText("Allowed in iPhone Settings.")).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Open notification settings" }),
	).toHaveCount(0);
	await expect(
		page.getByRole("switch", { name: "Enable notifications" }),
	).not.toBeChecked();
	const commands = await page.evaluate(
		() =>
			(window as unknown as { __permissionRecoveryCommands: string[] })
				.__permissionRecoveryCommands,
	);
	expect(commands).not.toContain("push_request_notification_permission");
	expect(commands).not.toContain("push_relay_register");
	expect(commands).not.toContain("push_token");

	// The next foreground pass holds both the status and background reads.
	await setPageVisibility(page, "hidden");
	await page.evaluate(() => {
		Object.assign(window, {
			__allowPermissionRead: false,
			__completePermissionReads: [],
			__permissionRecoveryCommands: [],
		});
	});
	await setPageVisibility(page, "visible");
	await expect
		.poll(async () =>
			page.evaluate(
				() =>
					(
						window as unknown as {
							__completePermissionReads: Array<() => void>;
						}
					).__completePermissionReads.length,
			),
		)
		.toBeGreaterThanOrEqual(2);
	const enable = page.getByRole("switch", { name: "Enable notifications" });
	await enable.click();
	await page.evaluate(() => {
		Object.assign(window, { __allowPermissionRead: true });
	});
	await expect
		.poll(async () =>
			page.evaluate(
				() =>
					(
						window as unknown as {
							__permissionRecoveryCommands: string[];
						}
					).__permissionRecoveryCommands.filter(
						(command) =>
							command === "push_request_notification_permission",
					).length,
			),
		)
		.toBe(1);
	await expect(enable).toBeEnabled();
	await expect(enable).not.toBeChecked();
	const after = await page.evaluate(() => {
		const state = window as unknown as {
			__completePermissionReads: Array<() => void>;
			__permissionRecoveryCommands: string[];
		};
		for (const reply of state.__completePermissionReads) reply();
		return state.__permissionRecoveryCommands;
	});
	expect(after).not.toContain("push_set_notifications_enabled");
	expect(after).not.toContain("push_relay_register");
	expect(after).not.toContain("push_token");
});
