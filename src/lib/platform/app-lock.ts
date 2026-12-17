import { invoke } from "@tauri-apps/api/core";
import z from "zod";

const statusSchema = z.object({
	enabled: z.boolean(),
	biometrics: z.boolean(),
	biometricsAvailable: z.boolean(),
	pinLength: z.union([z.literal(4), z.literal(6)]).catch(4).default(4),
	lockoutSeconds: z.number().int().nonnegative().catch(0).default(0),
});

export type AppLockStatus = z.infer<typeof statusSchema>;

export const APP_LOCK_OFF: AppLockStatus = {
	enabled: false,
	biometrics: false,
	biometricsAvailable: false,
	pinLength: 4,
	lockoutSeconds: 0,
};

const FAILURES = [
	"invalidPin",
	"wrongPin",
	"notSet",
	"biometricsUnavailable",
	"biometricsFailed",
	"store",
	"lockedOut",
] as const;

export type AppLockFailure = (typeof FAILURES)[number];

const failureSchema = z.object({
	reason: z.enum(FAILURES),
	detail: z.unknown().optional(),
});

export function parseAppLockStatus(value: unknown): AppLockStatus {
	return statusSchema.parse(value);
}

export function appLockFailure(error: unknown): AppLockFailure {
	return failureSchema.safeParse(error).data?.reason ?? "store";
}

/**
 * Seconds the native lock wants the user to wait after too many wrong PINs.
 * Zero when the failure is not a lockout.
 */
export function appLockWaitSeconds(error: unknown): number {
	const parsed = failureSchema.safeParse(error).data;
	if (parsed?.reason !== "lockedOut") return 0;
	const seconds = Number(parsed.detail);
	return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 1;
}

export async function readAppLockStatus(): Promise<AppLockStatus> {
	const value = await invoke("app_lock_status");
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
