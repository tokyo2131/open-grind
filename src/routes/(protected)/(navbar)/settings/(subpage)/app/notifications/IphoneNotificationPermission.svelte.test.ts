// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import type { NotificationPermission } from "#lib/push/types.ts";
import IphoneNotificationPermission from "./IphoneNotificationPermission.svelte";

const { read, open } = vi.hoisted(() => ({
	read: vi.fn<() => Promise<NotificationPermission>>(),
	open: vi.fn<() => Promise<void>>(),
}));
vi.mock("#lib/push/index.ts", () => ({
	notificationPermission: read,
	openNotificationSettings: open,
}));

beforeEach(() => {
	read.mockReset();
	open.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

it("shows iPhone permission separately and refreshes after a Settings visit", async () => {
	read.mockResolvedValueOnce({
		granted: false,
		state: "denied",
	}).mockResolvedValueOnce({ granted: true, state: "granted" });
	render(IphoneNotificationPermission);
	await expect(
		screen.findByText("Blocked in iPhone Settings."),
	).resolves.toBeTruthy();
	await fireEvent.click(
		screen.getByRole("button", { name: "Open notification settings" }),
	);
	expect(open).toHaveBeenCalledOnce();
	const visibility = vi.spyOn(document, "visibilityState", "get");
	visibility.mockReturnValue("hidden");
	document.dispatchEvent(new Event("visibilitychange"));
	expect(read).toHaveBeenCalledOnce();
	visibility.mockReturnValue("visible");
	document.dispatchEvent(new Event("visibilitychange"));
	await expect(
		screen.findByText("Allowed in iPhone Settings."),
	).resolves.toBeTruthy();
	expect(
		screen.getByText("This does not confirm that messages arrive."),
	).toBeTruthy();
});

it("does not show a late permission answer in an old account’s settings", async () => {
	const pending = Promise.withResolvers<NotificationPermission>();
	read.mockReturnValueOnce(pending.promise);
	render(IphoneNotificationPermission);
	await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());
	clearAccountCaches();
	pending.resolve({ granted: true, state: "granted" });
	await tick();
	expect(screen.queryByText("Allowed in iPhone Settings.")).toBeNull();
	expect(open).not.toHaveBeenCalled();
});

it("refreshes the status after the app’s permission request finishes", async () => {
	read.mockResolvedValueOnce({
		granted: false,
		state: "prompt",
	}).mockResolvedValueOnce({ granted: true, state: "granted" });
	const { rerender } = render(IphoneNotificationPermission);
	await expect(
		screen.findByText("iPhone permission has not been granted."),
	).resolves.toBeTruthy();
	await rerender({ permissionPending: true });
	expect(read).toHaveBeenCalledOnce();
	await rerender({ permissionPending: false });
	await expect(
		screen.findByText("Allowed in iPhone Settings."),
	).resolves.toBeTruthy();
	expect(read).toHaveBeenCalledTimes(2);
});

it("recovers from a failed permission read without opening Settings or prompting", async () => {
	read.mockRejectedValueOnce(new Error("Native bridge not ready"));
	read.mockResolvedValueOnce({ granted: false, state: "denied" });
	render(IphoneNotificationPermission);
	const retry = screen.getByRole("button", {
		name: "Retry notification status",
	});
	await vi.waitFor(() =>
		expect(retry.getAttribute("aria-disabled")).toBe("false"),
	);
	await fireEvent.click(retry);
	await screen.findByText("Blocked in iPhone Settings.");
	expect(read).toHaveBeenCalledTimes(2);
	expect(open).not.toHaveBeenCalled();
});

it("lets a stalled foreground read time out and ignores its later answer", async () => {
	const pending = Promise.withResolvers<NotificationPermission>();
	read.mockResolvedValueOnce({ granted: false, state: "denied" });
	read.mockReturnValueOnce(pending.promise);
	read.mockResolvedValueOnce({ granted: true, state: "granted" });
	render(IphoneNotificationPermission);
	await screen.findByText("Blocked in iPhone Settings.");
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	try {
		const visibility = vi.spyOn(document, "visibilityState", "get");
		visibility.mockReturnValue("hidden");
		document.dispatchEvent(new Event("visibilitychange"));
		visibility.mockReturnValue("visible");
		document.dispatchEvent(new Event("visibilitychange"));
		await tick();
		const retry = screen.getByRole("button", {
			name: "Retry notification status",
		});
		expect(retry.getAttribute("aria-disabled")).toBe("true");
		await vi.advanceTimersByTimeAsync(2_000);
		await tick();
		expect(retry.getAttribute("aria-disabled")).toBe("false");
		await fireEvent.click(retry);
		await tick();
		expect(screen.getByText("Allowed in iPhone Settings.")).toBeTruthy();
		pending.resolve({ granted: false, state: "denied" });
		await tick();
		expect(screen.queryByText("Blocked in iPhone Settings.")).toBeNull();
		expect(
			screen.queryByRole("button", {
				name: "Open notification settings",
			}),
		).toBeNull();
	} finally {
		vi.useRealTimers();
	}
});
