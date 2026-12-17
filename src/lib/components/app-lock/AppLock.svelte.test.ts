// @vitest-environment jsdom

import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

const ipc = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ipc);

const LOCKED = { enabled: true, biometrics: false, biometricsAvailable: false };
const WITH_BIOMETRICS = {
	enabled: true,
	biometrics: true,
	biometricsAvailable: true,
};

type Handler = (args?: Record<string, unknown>) => unknown;

function answer(handlers: Record<string, Handler>) {
	ipc.invoke.mockImplementation(
		async (command: string, args?: Record<string, unknown>) => {
			const handler = handlers[command];
			if (handler === undefined) throw new Error(`unexpected ${command}`);
			return await handler(args);
		},
	);
}

// The lock state lives at module level, so every test loads a fresh copy of
// the component, its state and the Svelte runtime they share.
let tl: typeof import("@testing-library/svelte");
let screen: typeof import("@testing-library/svelte").screen;
let fireEvent: typeof import("@testing-library/svelte").fireEvent;

async function mountLock() {
	tl = await import("@testing-library/svelte");
	({ screen, fireEvent } = tl);
	const { default: AppLock } = await import("./AppLock.svelte");
	const state = await import("#lib/platform/app-lock.svelte.ts");
	tl.render(AppLock);
	return state;
}

const lockDialog = () =>
	screen.findByRole("dialog", { name: "Enter your PIN" });
const progress = () => screen.getByRole("img", { name: /PIN digit/ });
const digit = (value: string) =>
	screen.getByRole("button", { name: `Digit ${value}` });

async function press(...keys: string[]) {
	for (const key of keys) await fireEvent.keyDown(window, { key });
}

// Transform the component and testing library once up front so the first
// test's dynamic import doesn't eat its 5 s budget on a busy machine.
beforeAll(async () => {
	await import("@testing-library/svelte");
	await import("./AppLock.svelte");
}, 60_000);

beforeEach(() => {
	vi.resetModules();
	ipc.invoke.mockReset();
	vi.spyOn(document, "hidden", "get").mockReturnValue(false);
});

afterEach(() => {
	tl?.cleanup();
	vi.restoreAllMocks();
});

describe("AppLock", () => {
	it("covers the app while the lock status is still loading", async () => {
		ipc.invoke.mockImplementation(() => new Promise(() => {}));
		const state = await mountLock();

		expect(screen.getByRole("status")).toBeTruthy();
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(state.appLockCanShowContent()).toBe(false);
	});

	it("keeps the app covered and offers a retry when the lock status can't be read", async () => {
		let reads = 0;
		answer({
			app_lock_status: () => {
				reads += 1;
				if (reads === 1) throw new Error("Keychain read failed");
				return LOCKED;
			},
		});
		const state = await mountLock();

		expect((await screen.findByRole("alert")).textContent).not.toBe("");
		expect(state.appLockCanShowContent()).toBe(false);
		await fireEvent.click(screen.getByRole("button"));

		await lockDialog();
		expect(state.appLockCanShowContent()).toBe(false);
	});

	it("shows nothing and reveals content when no PIN is set", async () => {
		answer({ app_lock_status: () => ({ ...LOCKED, enabled: false }) });
		const state = await mountLock();

		await vi.waitFor(() =>
			expect(state.appLockCanShowContent()).toBe(true),
		);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("announces how many digits have been entered", async () => {
		answer({ app_lock_status: () => LOCKED });
		await mountLock();
		await lockDialog();

		expect(progress().getAttribute("aria-label")).toBe(
			"No PIN digits entered",
		);
		await fireEvent.click(digit("1"));
		expect(progress().getAttribute("aria-label")).toBe(
			"1 PIN digit entered",
		);
		await fireEvent.click(digit("2"));
		expect(progress().getAttribute("aria-label")).toBe(
			"2 PIN digits entered",
		);
		await fireEvent.click(screen.getByRole("button", { name: "Delete" }));
		expect(progress().getAttribute("aria-label")).toBe(
			"1 PIN digit entered",
		);
	});

	it("unlocks with the right PIN typed on a hardware keyboard", async () => {
		const verify = vi.fn();
		answer({ app_lock_status: () => LOCKED, app_lock_verify: verify });
		const state = await mountLock();
		await lockDialog();

		await press("1", "9", "Backspace", "2", "3", "4");

		await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(verify).toHaveBeenCalledExactlyOnceWith({ pin: "1234" });
		expect(state.appLockCanShowContent()).toBe(true);
	});

	it("says the PIN was wrong, clears the entry and stays locked", async () => {
		answer({
			app_lock_status: () => LOCKED,
			app_lock_verify: vi.fn().mockRejectedValue({ reason: "wrongPin" }),
		});
		const state = await mountLock();
		await lockDialog();

		for (const value of ["0", "0", "0", "0"])
			await fireEvent.click(digit(value));

		expect((await screen.findByRole("alert")).textContent).toBe(
			"That PIN is incorrect.",
		);
		expect(progress().getAttribute("aria-label")).toBe(
			"No PIN digits entered",
		);
		expect(await lockDialog()).toBeTruthy();
		expect(state.appLockCanShowContent()).toBe(false);
	});

	it("tells a keystore failure apart from a wrong PIN", async () => {
		answer({
			app_lock_status: () => LOCKED,
			app_lock_verify: vi.fn().mockRejectedValue({ reason: "store" }),
		});
		await mountLock();
		await lockDialog();

		await press("1", "2", "3", "4");

		const alert = await screen.findByRole("alert");
		expect(alert.textContent).not.toBe("That PIN is incorrect.");
		expect(alert.textContent).not.toBe("");
	});

	it("locks again when the app goes to the background after unlocking", async () => {
		answer({ app_lock_status: () => LOCKED, app_lock_verify: () => {} });
		const state = await mountLock();
		await lockDialog();
		await press("1", "2", "3", "4");
		await vi.waitFor(() =>
			expect(state.appLockCanShowContent()).toBe(true),
		);

		const visibility = vi.spyOn(document, "visibilityState", "get");
		visibility.mockReturnValue("hidden");
		document.dispatchEvent(new Event("visibilitychange"));

		expect(state.appLockCanShowContent()).toBe(false);
		expect(await lockDialog()).toBeTruthy();
	});

	it("ignores digits typed while the app is unlocked", async () => {
		const verify = vi.fn();
		answer({ app_lock_status: () => LOCKED, app_lock_verify: verify });
		const state = await mountLock();
		await lockDialog();
		await press("1", "2", "3", "4");
		await vi.waitFor(() =>
			expect(state.appLockCanShowContent()).toBe(true),
		);

		await press("5", "6", "7", "8");

		expect(verify).toHaveBeenCalledOnce();
	});

	it("offers Face ID or Touch ID when enabled and unlocks with it", async () => {
		let allow = false;
		const deniedBiometrics = vi
			.fn()
			.mockRejectedValue({ reason: "biometricsFailed" });
		const biometric = vi.fn(() => {
			if (!allow) return deniedBiometrics();
		});
		answer({
			app_lock_status: () => WITH_BIOMETRICS,
			app_lock_unlock_biometrics: biometric,
		});
		const state = await mountLock();
		await lockDialog();
		await vi.waitFor(() => expect(biometric).toHaveBeenCalledOnce());
		expect(screen.queryByRole("alert")).toBeNull();

		allow = true;
		const retry = screen.getByRole("button", {
			name: "Unlock with Face ID or Touch ID",
		});
		await vi.waitFor(() => expect(retry).toHaveProperty("disabled", false));
		await fireEvent.click(retry);

		await vi.waitFor(() =>
			expect(state.appLockCanShowContent()).toBe(true),
		);
		expect(biometric).toHaveBeenCalledTimes(2);
	});

	it("explains a failed Face ID or Touch ID attempt the user asked for", async () => {
		answer({
			app_lock_status: () => WITH_BIOMETRICS,
			app_lock_unlock_biometrics: vi
				.fn()
				.mockRejectedValue({ reason: "biometricsFailed" }),
		});
		await mountLock();
		await lockDialog();
		await vi.waitFor(() => expect(ipc.invoke).toHaveBeenCalledTimes(2));

		const retry = screen.getByRole("button", {
			name: "Unlock with Face ID or Touch ID",
		});
		await vi.waitFor(() => expect(retry).toHaveProperty("disabled", false));
		await fireEvent.click(retry);

		expect((await screen.findByRole("alert")).textContent).toBe(
			"Face ID or Touch ID didn’t unlock the app.",
		);
	});

	it("turns the keypad off with a countdown after too many wrong PINs, then back on", async () => {
		const verify = vi
			.fn()
			.mockRejectedValue({ reason: "lockedOut", detail: 3 });
		answer({ app_lock_status: () => LOCKED, app_lock_verify: verify });
		const state = await mountLock();
		await lockDialog();
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
		try {
			await press("1", "1", "1", "1");

			await vi.waitFor(() =>
				expect((digit("5") as HTMLButtonElement).disabled).toBe(true),
			);
			expect(screen.getByText("Too many wrong PINs")).toBeTruthy();
			expect(screen.getByText("Try again in 0:03")).toBeTruthy();
			const status = screen.getByRole("status");
			expect(status.getAttribute("aria-live")).toBe("polite");
			expect(status.textContent?.trim()).toBe(
				"Too many wrong PINs. The keypad is off for 3 seconds.",
			);

			await press("2", "2", "2", "2");
			expect(verify).toHaveBeenCalledOnce();

			await vi.advanceTimersByTimeAsync(1000);
			expect(screen.getByText("Try again in 0:02")).toBeTruthy();

			await vi.advanceTimersByTimeAsync(2500);
			await vi.waitFor(() =>
				expect((digit("5") as HTMLButtonElement).disabled).toBe(false),
			);
			expect(screen.queryByText("Too many wrong PINs")).toBeNull();
			expect(screen.getByRole("status").textContent?.trim()).toBe(
				"You can enter your PIN again.",
			);
			expect(state.appLockCanShowContent()).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});

	it("keeps the keypad off when the app opens during a lockout", async () => {
		const verify = vi.fn();
		answer({
			app_lock_status: () => ({ ...LOCKED, lockoutSeconds: 120 }),
			app_lock_verify: verify,
		});
		await mountLock();
		await lockDialog();

		expect((digit("1") as HTMLButtonElement).disabled).toBe(true);
		expect(screen.getByText("Try again in 2:00")).toBeTruthy();
		await press("1", "2", "3", "4");
		expect(verify).not.toHaveBeenCalled();
	});

	it("asks for six digits when the saved PIN is a 6-digit one", async () => {
		const verify = vi.fn();
		answer({
			app_lock_status: () => ({ ...LOCKED, pinLength: 6 }),
			app_lock_verify: verify,
		});
		const state = await mountLock();
		await lockDialog();
		await vi.waitFor(() =>
			expect(progress().querySelectorAll("span")).toHaveLength(6),
		);

		await press("1", "2", "3", "4");
		expect(verify).not.toHaveBeenCalled();
		expect(progress().getAttribute("aria-label")).toBe(
			"4 PIN digits entered",
		);
		await press("5", "6");

		await vi.waitFor(() =>
			expect(state.appLockCanShowContent()).toBe(true),
		);
		expect(verify).toHaveBeenCalledExactlyOnceWith({ pin: "123456" });
	});

	it("falls back to the PIN without prompting when Face ID permission was taken away", async () => {
		const biometric = vi.fn();
		const verify = vi.fn();
		answer({
			app_lock_status: () => ({
				...WITH_BIOMETRICS,
				biometricsAvailable: false,
			}),
			app_lock_unlock_biometrics: biometric,
			app_lock_verify: verify,
		});
		const state = await mountLock();
		await lockDialog();

		expect(
			screen.queryByRole("button", {
				name: "Unlock with Face ID or Touch ID",
			}),
		).toBeNull();
		await press("1", "2", "3", "4");
		await vi.waitFor(() =>
			expect(state.appLockCanShowContent()).toBe(true),
		);
		expect(biometric).not.toHaveBeenCalled();
	});

	// The native snapshot shield (src-tauri/native/glass_dock.m) stays up until
	// `[data-slot=app-lock]` exists, so every covering state must carry it and
	// paint an opaque background over the app.
	describe("app-switcher privacy contract", () => {
		const gate = () => document.querySelector("[data-slot=app-lock]");
		const opaque = () => {
			const element = gate();
			expect(element).not.toBeNull();
			expect(element?.classList.contains("bg-background")).toBe(true);
			expect(element?.classList.contains("fixed")).toBe(true);
			expect(element?.classList.contains("inset-0")).toBe(true);
		};

		it("covers while the status loads", async () => {
			ipc.invoke.mockImplementation(() => new Promise(() => {}));
			await mountLock();
			opaque();
		});

		it("covers when the status can't be read", async () => {
			answer({
				app_lock_status: () => {
					throw new Error("Keychain read failed");
				},
			});
			await mountLock();
			await screen.findByRole("alert");
			opaque();
		});

		it("covers while locked and while locked out", async () => {
			answer({
				app_lock_status: () => ({ ...LOCKED, lockoutSeconds: 60 }),
			});
			await mountLock();
			await lockDialog();
			opaque();
			expect(
				document.querySelector("[data-slot=app-lock-lockout]"),
			).not.toBeNull();
		});

		it("covers again the moment the app is backgrounded after unlocking", async () => {
			answer({
				app_lock_status: () => LOCKED,
				app_lock_verify: () => {},
			});
			const state = await mountLock();
			await lockDialog();
			await press("1", "2", "3", "4");
			await vi.waitFor(() =>
				expect(state.appLockCanShowContent()).toBe(true),
			);
			expect(gate()).toBeNull();

			window.dispatchEvent(new Event("nightgilt-native-resume"));
			await vi.waitFor(() => opaque());
		});
	});
});
