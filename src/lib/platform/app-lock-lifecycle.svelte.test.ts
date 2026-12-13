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

	it("requires another PIN after a successful PIN check crosses a background transition", async () => {
		const state = await import("./app-lock.svelte");
		ipc.invoke.mockResolvedValueOnce({ enabled: true, biometrics: false, biometricsAvailable: false });
		const stop = state.startAppLock();
		try {
			await vi.waitFor(() => expect(state.appLockLocked()).toBe(true));
			let finish!: () => void;
			ipc.invoke.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
			const unlock = state.unlockWithPin("1234");
			const visible = vi.spyOn(document, "visibilityState", "get");
			visible.mockReturnValue("hidden");
			document.dispatchEvent(new Event("visibilitychange"));
			visible.mockReturnValue("visible");
			document.dispatchEvent(new Event("visibilitychange"));
			finish();
			await expect(unlock).resolves.toBe("failed");
			expect(state.appLockCanShowContent()).toBe(false);
		} finally {
			stop();
		}
	});
});
