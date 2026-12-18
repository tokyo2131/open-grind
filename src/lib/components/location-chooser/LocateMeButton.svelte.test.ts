import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ run: vi.fn(), abortStale: vi.fn() }));
vi.mock("#lib/location/location-request.svelte.ts", () => ({
	locationRequest: {
		run: mocks.run,
		abortStale: mocks.abortStale,
		generation: 1,
	},
}));
vi.mock("#lib/location/location-feedback.ts", () => ({
	reportLocationFailure: vi.fn(),
}));

import { reportLocationFailure } from "#lib/location/location-feedback.ts";
import LocateMeButton from "./LocateMeButton.svelte";

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

it("cancels its GPS request on leaving and ignores a late result", async () => {
	let finish!: (outcome: unknown) => void;
	mocks.run.mockImplementation(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	const onlocate = vi.fn();
	const { unmount } = render(LocateMeButton, { onlocate });
	await fireEvent.click(
		screen.getByRole("button", { name: "Go to current location" }),
	);
	unmount();
	expect(mocks.abortStale).toHaveBeenCalledExactlyOnceWith(1);
	finish({ status: "ok", coords: { lat: 52.52, lon: 13.405 } });
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(onlocate).not.toHaveBeenCalled();
});

it("reports a denied location permission (e.g. from the chat location sheet) instead of moving the pin", async () => {
	const denied = { status: "denied", missing: "permission" };
	mocks.run.mockResolvedValue(denied);
	const onlocate = vi.fn();
	render(LocateMeButton, { onlocate });
	const button = screen.getByRole<HTMLButtonElement>("button", {
		name: "Go to current location",
	});
	await fireEvent.click(button);
	await vi.waitFor(() =>
		expect(reportLocationFailure).toHaveBeenCalledExactlyOnceWith(denied),
	);
	expect(onlocate).not.toHaveBeenCalled();
	await vi.waitFor(() => expect(button.disabled).toBe(false));
});
