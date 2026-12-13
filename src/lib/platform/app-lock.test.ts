import { describe, expect, it } from "vitest";

import { appLockFailure, parseAppLockStatus } from "./app-lock";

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
		});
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
});
