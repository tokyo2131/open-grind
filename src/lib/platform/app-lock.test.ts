import { describe, expect, it } from "vitest";

import {
	appLockFailure,
	appLockWaitSeconds,
	parseAppLockStatus,
} from "./app-lock";

describe("app lock status", () => {
	it("reads a complete status and ignores a stored PIN field", () => {
		expect(
			parseAppLockStatus({
				enabled: true,
				biometrics: true,
				biometricsAvailable: true,
				pin: "1234",
			}),
		).toEqual({
			enabled: true,
			biometrics: true,
			biometricsAvailable: true,
			pinLength: 4,
			lockoutSeconds: 0,
		});
	});

	it("reads the PIN length and remaining lockout the native lock reports", () => {
		expect(
			parseAppLockStatus({
				enabled: true,
				biometrics: false,
				biometricsAvailable: false,
				pinLength: 6,
				lockoutSeconds: 42,
			}),
		).toMatchObject({ pinLength: 6, lockoutSeconds: 42 });
	});

	it("falls back to a 4-digit PIN and no lockout for odd values", () => {
		expect(
			parseAppLockStatus({
				enabled: true,
				biometrics: false,
				biometricsAvailable: false,
				pinLength: 5,
				lockoutSeconds: -3,
			}),
		).toMatchObject({ pinLength: 4, lockoutSeconds: 0 });
	});

	it("rejects a missing or malformed status rather than treating PIN as off", () => {
		for (const value of [
			null,
			undefined,
			"1234",
			{ enabled: true },
			{ pin: "1234" },
		]) {
			expect(() => parseAppLockStatus(value)).toThrow();
		}
	});

	it("names a wrong PIN separately from a keystore failure", () => {
		expect(appLockFailure({ reason: "wrongPin" })).toBe("wrongPin");
		expect(appLockFailure({ reason: "invalidPin" })).toBe("invalidPin");
		expect(appLockFailure({ reason: "biometricsFailed" })).toBe(
			"biometricsFailed",
		);
		expect(appLockFailure("1234")).toBe("store");
	});

	it("names a lockout and carries the wait from its detail", () => {
		const error = { reason: "lockedOut", detail: 30 };
		expect(appLockFailure(error)).toBe("lockedOut");
		expect(appLockWaitSeconds(error)).toBe(30);
		expect(appLockWaitSeconds({ reason: "lockedOut" })).toBe(1);
		expect(appLockWaitSeconds({ reason: "wrongPin" })).toBe(0);
		expect(appLockWaitSeconds("boom")).toBe(0);
	});
});
