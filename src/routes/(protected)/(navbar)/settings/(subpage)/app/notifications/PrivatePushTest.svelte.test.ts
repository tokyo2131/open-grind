import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PSEUDO_MESSAGE } from "#lib/i18n/fixtures/pseudo-message.ts";
import { setLocale } from "#lib/i18n/index.ts";
import { runningOn } from "#lib/test/platform.ts";
import PrivatePushTest from "./PrivatePushTest.svelte";

const { available, prepare, invoke } = vi.hoisted(() => ({
	available: vi.fn(),
	prepare: vi.fn(),
	invoke: vi.fn(),
}));
vi.mock("./private-push-test.ts", () => ({
	privatePushTestAvailable: available,
	preparePrivatePushTest: prepare,
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

beforeEach(() => {
	invoke.mockReset().mockResolvedValue(undefined);
	available.mockReset().mockResolvedValue(false);
	prepare.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

it("hides the diagnostic when the native build disables it", async () => {
	runningOn("ios");
	render(PrivatePushTest);
	await waitFor(() => expect(available).toHaveBeenCalledOnce());
	expect(screen.queryByRole("button")).toBeNull();
	expect(prepare).not.toHaveBeenCalled();
});

it("prepares the diagnostic only after a tap", async () => {
	runningOn("ios");
	available.mockResolvedValue(true);
	render(PrivatePushTest);
	const button = await screen.findByRole("button", {
		name: "Prepare Apple push test",
	});
	expect(prepare).not.toHaveBeenCalled();
	button.click();
	await waitFor(() => expect(prepare).toHaveBeenCalledOnce());
});

it("reports that preparing the native prompt does not verify delivery", async () => {
	runningOn("ios");
	available.mockResolvedValue(true);
	render(PrivatePushTest);
	const button = await screen.findByRole("button", {
		name: "Prepare Apple push test",
	});
	button.click();
	await screen.findByText(
		"The native prompt was opened. Apple delivery remains unverified until a test notification arrives.",
	);
	expect(prepare).toHaveBeenCalledOnce();
});

it("reports preparation failure without exposing native error details", async () => {
	runningOn("ios");
	available.mockResolvedValue(true);
	prepare.mockRejectedValue("Native failure: SECRET_TEST_TOKEN");
	render(PrivatePushTest);
	const button = await screen.findByRole("button", {
		name: "Prepare Apple push test",
	});
	button.click();
	const alert = await screen.findByRole("alert");
	expect(alert.textContent).toBe(
		"Could not prepare the Apple push test. Check notification permission in Settings and try again.",
	);
	expect(screen.queryByText(/SECRET_TEST_TOKEN/)).toBeNull();
	expect(
		screen.queryByRole("button", { name: "Open iPhone Settings" }),
	).toBeNull();
	expect(screen.queryByRole("status")).toBeNull();
	expect(button).not.toHaveProperty("disabled", true);
});

it("keeps denied permission actionable and follows the active locale", async () => {
	runningOn("ios");
	available.mockResolvedValue(true);
	prepare.mockRejectedValue(
		"Allow Nightgilt notifications in iPhone Settings, then try again.",
	);
	render(PrivatePushTest);
	const button = await screen.findByRole("button", {
		name: "Prepare Apple push test",
	});
	button.click();
	const alert = await screen.findByRole("alert");
	expect(alert.textContent).toBe(
		"Allow Nightgilt notifications in iPhone Settings, then try again.",
	);
	try {
		await setLocale({ locale: "en-XA" });
		await waitFor(() =>
			expect(alert.textContent?.trim()).toMatch(PSEUDO_MESSAGE),
		);
		expect(
			screen.getByRole("region", { name: PSEUDO_MESSAGE }),
		).toBeTruthy();
		expect(
			screen.getAllByRole("button", { name: PSEUDO_MESSAGE }),
		).toHaveLength(2);
	} finally {
		await setLocale({ locale: "en" });
	}
});

it("opens iPhone Settings after denial and requires an explicit retry on return", async () => {
	runningOn("ios");
	available.mockResolvedValue(true);
	prepare.mockRejectedValueOnce(
		"Allow Nightgilt notifications in iPhone Settings, then try again.",
	);
	render(PrivatePushTest);
	const prepareButton = await screen.findByRole("button", {
		name: "Prepare Apple push test",
	});
	prepareButton.click();
	const settingsButton = await screen.findByRole("button", {
		name: "Open iPhone Settings",
	});
	settingsButton.click();
	await waitFor(() =>
		expect(invoke).toHaveBeenCalledExactlyOnceWith("open_app_settings"),
	);
	window.dispatchEvent(new Event("focus"));
	expect(prepare).toHaveBeenCalledOnce();
	await waitFor(() =>
		expect(prepareButton).toHaveProperty("disabled", false),
	);
	prepareButton.click();
	await screen.findByRole("status");
	expect(prepare).toHaveBeenCalledTimes(2);
	expect(
		screen.queryByRole("button", { name: "Open iPhone Settings" }),
	).toBeNull();
});

it("keeps Settings recovery available after a failed native open without leaking the rejection", async () => {
	runningOn("ios");
	available.mockResolvedValue(true);
	prepare.mockRejectedValueOnce(
		"Allow Nightgilt notifications in iPhone Settings, then try again.",
	);
	invoke.mockRejectedValueOnce("SECRET_SETTINGS_DETAIL");
	render(PrivatePushTest);
	(
		await screen.findByRole("button", { name: "Prepare Apple push test" })
	).click();
	const settingsButton = await screen.findByRole("button", {
		name: "Open iPhone Settings",
	});
	settingsButton.click();
	const hint = await screen.findByText(
		"Couldn’t open Settings. Open the Settings app, find Nightgilt, and allow notifications.",
	);
	expect(screen.queryByText(/SECRET_SETTINGS_DETAIL/)).toBeNull();
	expect(settingsButton).toHaveProperty("disabled", false);
	settingsButton.click();
	await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
	expect(hint.isConnected).toBe(false);
	expect(prepare).toHaveBeenCalledOnce();
});
