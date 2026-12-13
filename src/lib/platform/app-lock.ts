import { invoke } from "@tauri-apps/api/core";
import z from "zod";

const statusSchema = z.object({
	enabled: z.boolean(),
	biometrics: z.boolean(),
	biometricsAvailable: z.boolean(),
});

export type AppLockStatus = z.infer<typeof statusSchema>;

export const APP_LOCK_OFF: AppLockStatus = {
	enabled: false,
	biometrics: false,
	biometricsAvailable: false,
};

const FAILURES = [
	"invalidPin",
	"wrongPin",
	"notSet",
	"biometricsUnavailable",
	"biometricsFailed",
	"store",
] as const;

export type AppLockFailure = (typeof FAILURES)[number];

const failureSchema = z.object({ reason: z.enum(FAILURES) });

export function parseAppLockStatus(value: unknown): AppLockStatus {
	return statusSchema.safeParse(value).data ?? APP_LOCK_OFF;
}

export function appLockFailure(error: unknown): AppLockFailure {
	return failureSchema.safeParse(error).data?.reason ?? "store";
}

export async function readAppLockStatus(): Promise<AppLockStatus> {
	const value = await invoke("app_lock_status").catch(() => null);
	return parseAppLockStatus(value);
}

export function setAppPin(pin: string, current: string | null): Promise<void> {
	return invoke("app_lock_set_pin", { pin, current });
}

export function verifyAppPin(pin: string): Promise<void> {
	return invoke("app_lock_verify", { pin });
}

export function disableAppPin(pin: string): Promise<void> {
	return invoke("app_lock_disable", { pin });
}

export function setAppBiometrics(pin: string, enabled: boolean): Promise<void> {
	return invoke("app_lock_set_biometrics", { pin, enabled });
}

export function unlockAppWithBiometrics(): Promise<void> {
	return invoke("app_lock_unlock_biometrics");
}
