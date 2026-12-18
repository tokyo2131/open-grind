import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ipc = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ipc);

describe("protected app content during lifecycle transitions", () => {
	beforeEach(() => {
		vi.resetModules();
		ipc.invoke.mockReset();
	});
	afterEach(() => vi.restoreAllMocks());

	it("does not mount protected content while lock status is pending or unavailable", async () => {
		const state = await import("./app-lock.svelte");
		ipc.invoke.mockRejectedValueOnce(new Error("Keychain read failed"));
		expect(state.appLockCanShowContent()).toBe(false);
		const loading = state.refreshAppLock({ lock: true });
		expect(state.appLockCanShowContent()).toBe(false);
		await expect(loading).rejects.toThrow("Keychain read failed");
		expect(state.appLockStatusFailed()).toBe(true);
		expect(state.appLockCanShowContent()).toBe(false);
	});

	it("does not reveal content after storage recovers until the PIN is verified", async () => {
		const state = await import("./app-lock.svelte");
		ipc.invoke.mockRejectedValueOnce({ reason: "store" });
		await expect(
			state.refreshAppLock({ lock: true }),
		).rejects.toMatchObject({ reason: "store" });
		expect(state.appLockCanShowContent()).toBe(false);

		ipc.invoke.mockResolvedValueOnce({
			enabled: true,
			biometrics: false,
			biometricsAvailable: false,
		});
		await state.refreshAppLock({ lock: true });
		expect(state.appLockStatusFailed()).toBe(false);
		expect(state.appLockLocked()).toBe(true);

		ipc.invoke.mockRejectedValueOnce({ reason: "wrongPin" });
		await expect(state.unlockWithPin("0000")).resolves.toEqual({
			outcome: "wrong",
			wait: 0,
		});
		expect(state.appLockCanShowContent()).toBe(false);

		vi.spyOn(document, "hidden", "get").mockReturnValue(false);
		ipc.invoke.mockResolvedValueOnce(undefined);
		await expect(state.unlockWithPin("1234")).resolves.toEqual({
			outcome: "ok",
			wait: 0,
		});
		expect(state.appLockCanShowContent()).toBe(true);
	});

	it("requires another PIN after a successful PIN check crosses a background transition", async () => {
		const state = await import("./app-lock.svelte");
		ipc.invoke.mockResolvedValueOnce({
			enabled: true,
			biometrics: false,
			biometricsAvailable: false,
		});
		const stop = state.startAppLock();
		try {
			await vi.waitFor(() => expect(state.appLockLocked()).toBe(true));
			let finish!: () => void;
			ipc.invoke.mockImplementationOnce(
				() =>
					new Promise<void>((resolve) => {
						finish = resolve;
					}),
			);
			const unlock = state.unlockWithPin("1234");
			const visible = vi.spyOn(document, "visibilityState", "get");
			visible.mockReturnValue("hidden");
			document.dispatchEvent(new Event("visibilitychange"));
			visible.mockReturnValue("visible");
			document.dispatchEvent(new Event("visibilitychange"));
			finish();
			await expect(unlock).resolves.toEqual({
				outcome: "failed",
				wait: 0,
			});
			expect(state.appLockCanShowContent()).toBe(false);
		} finally {
			stop();
		}
	});

	it("returns the remaining wait when the native lock is locked out", async () => {
		const state = await import("./app-lock.svelte");
		ipc.invoke.mockResolvedValueOnce({
			enabled: true,
			biometrics: false,
			biometricsAvailable: false,
			lockoutSeconds: 12,
		});
		const before = Date.now();
		await state.refreshAppLock({ lock: true });
		expect(state.appLockLockedUntil()).toBeGreaterThanOrEqual(
			before + 12_000,
		);

		ipc.invoke.mockRejectedValueOnce({ reason: "lockedOut", detail: 30 });
		await expect(state.unlockWithPin("1111")).resolves.toEqual({
			outcome: "lockedOut",
			wait: 30,
		});
		expect(state.appLockLockedUntil()).toBeGreaterThanOrEqual(
			before + 30_000,
		);
		expect(state.appLockCanShowContent()).toBe(false);
	});
});
