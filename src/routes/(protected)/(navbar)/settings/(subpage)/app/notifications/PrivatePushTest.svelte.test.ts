import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { runningOn } from "#lib/test/platform.ts";
import PrivatePushTest from "./PrivatePushTest.svelte";

const { available, prepare } = vi.hoisted(() => ({
	available: vi.fn(),
	prepare: vi.fn(),
}));
vi.mock("./private-push-test.ts", () => ({
	privatePushTestAvailable: available,
	preparePrivatePushTest: prepare,
}));

beforeEach(() => {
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
	const button = await screen.findByRole("button", { name: "Prepare Apple push test" });
	button.click();
	await screen.findByText("The native prompt was opened. Apple delivery remains unverified until a test notification arrives.");
	expect(prepare).toHaveBeenCalledOnce();
});
