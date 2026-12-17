import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	account,
	addon,
	appUpdate,
	freshModule,
	granted,
	nativeMode,
	preferences,
	push,
	resetPushMocks,
	sonner,
	toasts,
	token,
} from "./push-test-helpers";
import type { NotificationPermission } from "./types";

const { platform } = vi.hoisted(() => ({
	platform: vi.fn<() => "ios" | "android">(),
}));
vi.mock("@tauri-apps/plugin-os", () => ({ platform }));
vi.mock("./index", () => push);
vi.mock("#lib/updates/addon.svelte.ts", () => addon);
vi.mock("#lib/updates/app-update.ts", () => appUpdate);
vi.mock("#lib/api/settings/account.ts", () => account);
vi.mock("#lib/api/error-toast.ts", () => toasts);
vi.mock("#lib/app-data/preferences.svelte.ts", () => preferences);
vi.mock("svelte-sonner", () => sonner);

const unasked: NotificationPermission = { granted: false, state: "prompt" };
const refusedOnce: NotificationPermission = {
	granted: false,
	state: "prompt-with-rationale",
};
const blocked: NotificationPermission = { granted: false, state: "denied" };

beforeEach(() => {
	resetPushMocks();
	platform.mockReturnValue("android");
	preferences.stored.notificationsEnabled = false;
	push.notificationPermission.mockResolvedValue(unasked);
});

async function sentToSettings() {
	push.notificationPermission.mockResolvedValue(blocked);
	const module = await freshModule();
	await module.toggleNotifications(true);
	expect(push.openNotificationSettings).toHaveBeenCalledOnce();
	return module;
}

describe("asking for the notification permission", () => {
	it("asks Android before it turns anything on", async () => {
		const module = await freshModule();

		await module.toggleNotifications(true);

		expect(push.requestNotificationPermission).toHaveBeenCalledOnce();
		expect(push.setNotificationsEnabled).toHaveBeenCalledWith(true);
		expect(module.notificationSettings.enabled).toBe(true);
	});

	it.each([
		["the first time", refusedOnce],
		["for good", blocked],
	])(
		"stays off without opening settings when the user refuses the prompt %s",
		async (_, answer) => {
			push.requestNotificationPermission.mockResolvedValue(answer);
			const module = await freshModule();

			await module.toggleNotifications(true);

			expect(push.openNotificationSettings).not.toHaveBeenCalled();
			expect(push.setNotificationsEnabled).not.toHaveBeenCalled();
			expect(module.notificationSettings.enabled).toBe(false);
		},
	);

	it("sends a user Android no longer asks straight to its settings", async () => {
		const module = await sentToSettings();

		expect(push.requestNotificationPermission).not.toHaveBeenCalled();
		expect(module.notificationSettings.enabled).toBe(false);
	});
});

describe("coming back from Android settings", () => {
	it("turns notifications on when the permission was granted there", async () => {
		const module = await sentToSettings();
		push.notificationPermission.mockResolvedValue(granted);

		await module.reconcileNotifications();

		expect(push.setNotificationsEnabled).toHaveBeenLastCalledWith(true);
		expect(module.notificationSettings.enabled).toBe(true);
	});

	it("registers for Fast mode the same way the switch does", async () => {
		nativeMode("fast");
		const module = await sentToSettings();
		push.notificationPermission.mockResolvedValue(granted);

		await module.reconcileNotifications();

		expect(account.registerPushToken).toHaveBeenCalledWith(token);
		expect(module.notificationSettings.mode).toBe("fast");
	});

	it("stays off when the user came back without granting it, and forgets the trip", async () => {
		const module = await sentToSettings();
		await module.reconcileNotifications();
		push.notificationPermission.mockResolvedValue(granted);

		await module.reconcileNotifications();

		expect(push.setNotificationsEnabled).not.toHaveBeenCalledWith(true);
		expect(module.notificationSettings.enabled).toBe(false);
	});

	it("does not carry the old account’s settings consent into a new account", async () => {
		const module = await sentToSettings();
		(await import("#lib/api/account-caches.ts")).clearAccountCaches();
		push.notificationPermission.mockResolvedValue(granted);

		await module.reconcileNotifications();

		expect(push.setNotificationsEnabled).not.toHaveBeenCalledWith(true);
		expect(module.notificationSettings.enabled).toBe(false);
	});

	it("drops an OS permission reply after an account reset", async () => {
		const pending = Promise.withResolvers<NotificationPermission>();
		push.requestNotificationPermission.mockReturnValueOnce(pending.promise);
		const module = await freshModule();
		const toggle = module.toggleNotifications(true);
		await vi.waitFor(() =>
			expect(push.requestNotificationPermission).toHaveBeenCalledOnce(),
		);
		(await import("#lib/api/account-caches.ts")).clearAccountCaches();
		pending.resolve(granted);
		await toggle;

		expect(push.setNotificationsEnabled).not.toHaveBeenCalledWith(true);
		expect(module.notificationSettings.enabled).toBe(false);
		expect(module.notificationSettings.permissionPending).toBe(false);
	});

	it("does not remember a trip that never opened settings", async () => {
		push.notificationPermission.mockResolvedValue(blocked);
		push.openNotificationSettings.mockRejectedValue(
			new Error("settings-unavailable"),
		);
		const module = await freshModule();
		await module.toggleNotifications(true);
		push.notificationPermission.mockResolvedValue(granted);

		await module.reconcileNotifications();

		expect(module.notificationSettings.enabled).toBe(false);
	});
});

describe("recovering iPhone notification controls", () => {
	beforeEach(() => {
		platform.mockReturnValue("ios");
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	});
	afterEach(() => vi.useRealTimers());

	it("releases a queued explicit action after a stalled background permission read", async () => {
		const held = Promise.withResolvers<NotificationPermission>();
		push.notificationPermission.mockReturnValueOnce(held.promise);
		push.requestNotificationPermission.mockResolvedValueOnce(blocked);
		const module = await freshModule();
		const reconcile = module.reconcileNotifications();
		await vi.advanceTimersByTimeAsync(0);
		expect(push.notificationPermission).toHaveBeenCalledOnce();
		const toggle = module.toggleNotifications(true);
		expect(module.notificationSettings.permissionPending).toBe(true);
		await vi.advanceTimersByTimeAsync(2_000);
		expect(push.requestNotificationPermission).toHaveBeenCalledOnce();
		await Promise.all([reconcile, toggle]);
		held.resolve(granted);
		await vi.advanceTimersByTimeAsync(0);
		expect(module.notificationSettings.permissionPending).toBe(false);
		expect(push.setNotificationsEnabled).not.toHaveBeenCalled();
		expect(push.registerRelay).not.toHaveBeenCalled();
	});

	it("leaves the current preference alone when an explicit read times out", async () => {
		push.notificationPermission.mockReturnValueOnce(new Promise(() => {}));
		const module = await freshModule();
		const toggle = module.toggleNotifications(true);
		await vi.advanceTimersByTimeAsync(2_000);
		expect(module.notificationSettings.permissionPending).toBe(false);
		await toggle;
		expect(push.openNotificationSettings).not.toHaveBeenCalled();
		expect(push.requestNotificationPermission).not.toHaveBeenCalled();
		expect(push.setNotificationsEnabled).not.toHaveBeenCalled();
		expect(toasts.showErrorToast).toHaveBeenCalledOnce();
	});

	it("keeps an explicitly started Settings trip through an unavailable read, not through a known refusal", async () => {
		const module = await sentToSettings();
		push.notificationPermission.mockRejectedValueOnce(
			new Error("Unavailable"),
		);
		await module.reconcileNotifications();
		expect(push.setNotificationsEnabled).not.toHaveBeenCalled();
		push.notificationPermission.mockResolvedValue(granted);
		await module.reconcileNotifications();
		expect(push.setNotificationsEnabled).toHaveBeenCalledExactlyOnceWith(
			true,
		);
		expect(push.requestNotificationPermission).not.toHaveBeenCalled();
	});

	it("does not disable saved alerts or use the relay when permission is unknown", async () => {
		preferences.stored.notificationsEnabled = true;
		push.notificationPermission.mockRejectedValueOnce(
			new Error("Unavailable"),
		);
		const module = await freshModule();
		await module.reconcileNotifications();
		expect(module.notificationSettings.enabled).toBe(true);
		expect(push.setNotificationsEnabled).not.toHaveBeenCalled();
		expect(push.maintainRelay).not.toHaveBeenCalled();
		expect(push.registerRelay).not.toHaveBeenCalled();
	});
});
