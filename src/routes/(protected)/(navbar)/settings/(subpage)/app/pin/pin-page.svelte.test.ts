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

	it("announces each new step of choosing a PIN", async () => {
		status(off);
		render(PinPage);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Set a PIN" }),
		);
		const prompt = screen.getByText("Choose a 4-digit PIN");
		expect(prompt.getAttribute("aria-live")).toBe("polite");

		await typePin("1234");

		expect(prompt.textContent.trim()).toBe("Enter the PIN again");
	});

	it("takes the PIN from a hardware keyboard, Backspace included", async () => {
		status(off);
		render(PinPage);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Set a PIN" }),
		);

		for (const key of ["1", "2", "9", "Backspace", "3", "4"])
			await fireEvent.keyDown(window, { key });
		for (const key of "1234") await fireEvent.keyDown(window, { key });

		await vi.waitFor(() =>
			expect(tauri.invoke).toHaveBeenCalledWith("app_lock_set_pin", {
				pin: "1234",
				current: null,
			}),
		);
	});

	it("leaves keystrokes alone until a PIN step is open", async () => {
		status(off);
		render(PinPage);
		await screen.findByRole("button", { name: "Set a PIN" });

		for (const key of "12341234") await fireEvent.keyDown(window, { key });

		expect(tauri.invoke).not.toHaveBeenCalledWith(
			"app_lock_set_pin",
			expect.anything(),
		);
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

	it("offers a 4- or 6-digit PIN and sets a 6-digit one after it is entered twice", async () => {
		status(off);
		render(PinPage);
		await fireEvent.click(
			await screen.findByRole("button", { name: "Set a PIN" }),
		);
		const lengths = screen.getByRole("radiogroup", { name: "PIN length" });
		const four = screen.getByRole("radio", { name: "4 digits" });
		const six = screen.getByRole("radio", { name: "6 digits" });
		expect(lengths.contains(six)).toBe(true);
		expect(four.getAttribute("aria-checked")).toBe("true");

		await fireEvent.click(six);
		expect(six.getAttribute("aria-checked")).toBe("true");
		expect(screen.getByText("Choose a 6-digit PIN")).toBeTruthy();

		await typePin("1234");
		expect(screen.queryByRole("radiogroup")).toBeNull();
		await typePin("56");
		expect(screen.getByText("Enter the PIN again")).toBeTruthy();
		await typePin("123456");

		await vi.waitFor(() =>
			expect(tauri.invoke).toHaveBeenCalledWith("app_lock_set_pin", {
				pin: "123456",
				current: null,
			}),
		);
	});
});
