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

	describe("changing an existing PIN", () => {
		const on = { ...off, enabled: true, pinLength: 4 };

		function answer(
			setPin: (args: { pin: string; current: string | null }) => unknown,
		) {
			tauri.invoke.mockImplementation(
				async (command: string, args?: unknown) => {
					if (command === "app_lock_status") return on;
					if (command === "app_lock_set_pin")
						return await setPin(
							args as { pin: string; current: string },
						);
					return undefined;
				},
			);
		}

		it("asks for the current PIN, then the new one twice, and sends both", async () => {
			const setPin = vi.fn();
			answer(setPin);
			render(PinPage);
			await fireEvent.click(
				await screen.findByRole("button", { name: "Change PIN" }),
			);
			expect(screen.getByText("Enter your current PIN")).toBeTruthy();
			expect(screen.queryByRole("radiogroup")).toBeNull();

			await typePin("1234");
			expect(setPin).not.toHaveBeenCalled();
			expect(screen.getByText("Choose a new PIN")).toBeTruthy();
			expect(
				screen.getByRole("radiogroup", { name: "PIN length" }),
			).toBeTruthy();

			await typePin("5678");
			expect(screen.getByText("Enter the PIN again")).toBeTruthy();
			await typePin("5678");

			await vi.waitFor(() =>
				expect(setPin).toHaveBeenCalledExactlyOnceWith({
					pin: "5678",
					current: "1234",
				}),
			);
			expect(
				await screen.findByRole("button", { name: "Change PIN" }),
			).toBeTruthy();
		});

		it("starts the new PIN over when the confirmation doesn't match", async () => {
			const setPin = vi.fn();
			answer(setPin);
			render(PinPage);
			await fireEvent.click(
				await screen.findByRole("button", { name: "Change PIN" }),
			);
			await typePin("1234");
			await typePin("5678");
			await typePin("5679");

			expect((await screen.findByRole("alert")).textContent).toContain(
				"don’t match",
			);
			expect(screen.getByText("Choose a new PIN")).toBeTruthy();
			expect(setPin).not.toHaveBeenCalled();
		});

		it("says the current PIN was wrong and does not change it", async () => {
			answer(vi.fn().mockRejectedValue({ reason: "wrongPin" }));
			render(PinPage);
			await fireEvent.click(
				await screen.findByRole("button", { name: "Change PIN" }),
			);
			await typePin("0000");
			await typePin("5678");
			await typePin("5678");

			expect((await screen.findByRole("alert")).textContent).toBe(
				"That PIN is incorrect.",
			);
			expect(screen.getByText("Enter your current PIN")).toBeTruthy();
			expect(
				screen.queryByRole("button", { name: "Change PIN" }),
			).toBeNull();
		});

		it("says when too many wrong PINs have locked changes out", async () => {
			answer(
				vi.fn().mockRejectedValue({ reason: "lockedOut", detail: 90 }),
			);
			render(PinPage);
			await fireEvent.click(
				await screen.findByRole("button", { name: "Change PIN" }),
			);
			await typePin("0000");
			await typePin("5678");
			await typePin("5678");

			expect((await screen.findByRole("alert")).textContent).toBe(
				"Too many wrong PINs. Try again in 1:30",
			);
		});

		it("can move a 4-digit PIN to a 6-digit one", async () => {
			const setPin = vi.fn();
			answer(setPin);
			render(PinPage);
			await fireEvent.click(
				await screen.findByRole("button", { name: "Change PIN" }),
			);
			await typePin("1234");
			await fireEvent.click(
				screen.getByRole("radio", { name: "6 digits" }),
			);
			await typePin("246810");
			await typePin("246810");

			await vi.waitFor(() =>
				expect(setPin).toHaveBeenCalledExactlyOnceWith({
					pin: "246810",
					current: "1234",
				}),
			);
		});

		it("types the current PIN at its saved 6-digit length", async () => {
			const setPin = vi.fn();
			tauri.invoke.mockImplementation(
				async (command: string, args?: unknown) =>
					command === "app_lock_status"
						? { ...on, pinLength: 6 }
						: command === "app_lock_set_pin"
							? await setPin(args)
							: undefined,
			);
			render(PinPage);
			await fireEvent.click(
				await screen.findByRole("button", { name: "Change PIN" }),
			);
			await typePin("1234");
			expect(screen.getByText("Enter your current PIN")).toBeTruthy();
			await typePin("56");
			expect(screen.getByText("Choose a new PIN")).toBeTruthy();
		});
	});

	describe("Face ID / Touch ID permission", () => {
		function device(
			setBiometrics: () => unknown,
			reads: Record<string, unknown>[],
		) {
			let read = 0;
			tauri.invoke.mockImplementation(async (command: string) => {
				if (command === "app_lock_status")
					return reads[Math.min(read++, reads.length - 1)];
				if (command === "app_lock_set_biometrics")
					return await setBiometrics();
				return undefined;
			});
		}
		const canUse = { ...off, enabled: true, biometricsAvailable: true };

		it("explains a denied Face ID permission, keeps it off and hides the switch", async () => {
			device(
				vi.fn().mockRejectedValue({ reason: "biometricsUnavailable" }),
				[canUse, { ...canUse, biometricsAvailable: false }],
			);
			render(PinPage);
			await fireEvent.click(
				await screen.findByRole("switch", { name: /Face ID/ }),
			);
			await typePin("1234");

			expect((await screen.findByRole("alert")).textContent).toContain(
				"Allow Nightgilt to use Face ID",
			);
			await vi.waitFor(() =>
				expect(
					screen.queryByRole("switch", { name: /Face ID/ }),
				).toBeNull(),
			);
			expect(
				screen.getByRole("button", { name: "Change PIN" }),
			).toBeTruthy();
		});

		it("leaves Face ID off when the confirming check fails", async () => {
			device(vi.fn().mockRejectedValue({ reason: "biometricsFailed" }), [
				canUse,
			]);
			render(PinPage);
			const toggle = await screen.findByRole("switch", {
				name: /Face ID/,
			});
			await fireEvent.click(toggle);
			await typePin("1234");

			expect((await screen.findByRole("alert")).textContent).toContain(
				"still off",
			);
			expect(
				(
					await screen.findByRole("switch", { name: /Face ID/ })
				).getAttribute("aria-checked"),
			).toBe("false");
		});

		it("says the lock status could not be read", async () => {
			tauri.invoke.mockRejectedValue(new Error("unavailable"));
			render(PinPage);
			expect((await screen.findByRole("alert")).textContent).toBe(
				"Could not read app lock. Your content is hidden.",
			);
		});

		it("still says a wrong PIN is wrong when turning Face ID on", async () => {
			device(vi.fn().mockRejectedValue({ reason: "wrongPin" }), [canUse]);
			render(PinPage);
			await fireEvent.click(
				await screen.findByRole("switch", { name: /Face ID/ }),
			);
			await typePin("0000");

			expect((await screen.findByRole("alert")).textContent).toBe(
				"That PIN is incorrect.",
			);
		});
	});
});
