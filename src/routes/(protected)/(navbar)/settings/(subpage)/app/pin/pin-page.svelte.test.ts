// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => tauri);

import PinPage from "./+page.svelte";

const off = { enabled: false, biometrics: false, biometricsAvailable: false };

afterEach(() => {
	cleanup();
	tauri.invoke.mockReset();
});

function status(value: unknown) {
	tauri.invoke.mockImplementation((command: string) =>
		command === "app_lock_status"
			? Promise.resolve(value)
			: Promise.resolve(undefined),
	);
}

async function typePin(pin: string) {
	for (const digit of pin) {
		await fireEvent.click(
			screen.getByRole("button", { name: `Digit ${digit}` }),
		);
	}
}

describe("the PIN settings", () => {
	it("sets a PIN only after the same four digits are entered twice", async () => {
		status(off);
		render(PinPage);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Set a PIN" }),
		);

		await typePin("1234");
		expect(tauri.invoke).not.toHaveBeenCalledWith(
			"app_lock_set_pin",
			expect.anything(),
		);
		await typePin("1235");
		expect((await screen.findByRole("alert")).textContent).toContain(
			"don’t match",
		);

		await typePin("1234");
		await typePin("1234");
		expect(tauri.invoke).toHaveBeenCalledWith("app_lock_set_pin", {
			pin: "1234",
			current: null,
		});
	});

	it("offers Face ID only when this device can use it", async () => {
		status({ enabled: true, biometrics: false, biometricsAvailable: true });
		render(PinPage);

		expect(
			await screen.findByRole("switch", { name: /Face ID/ }),
		).toBeTruthy();
		expect(screen.getByRole("button", { name: "Change PIN" })).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "Turn off PIN" }),
		).toBeTruthy();
	});
});
