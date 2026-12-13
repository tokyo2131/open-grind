import {
	APP_LOCK_OFF,
	appLockFailure,
	type AppLockStatus,
	readAppLockStatus,
	unlockAppWithBiometrics,
	verifyAppPin,
} from "./app-lock";

let status = $state<AppLockStatus>(APP_LOCK_OFF);
let locked = $state(true);
let known = $state(false);
let failed = $state(false);
let generation = 0;
let resume = $state(0);
let prompting = false;
let watching = false;

export function appLockStatus(): AppLockStatus {
	return status;
}

export function appLockLocked(): boolean {
	return locked && status.enabled;
}

export function appLockCanShowContent(): boolean {
	return known && !locked;
}

export function appLockStatusFailed(): boolean {
	return failed;
}

export function appLockResume(): number {
	return resume;
}

export async function refreshAppLock({
	lock,
}: {
	lock: boolean;
}): Promise<AppLockStatus> {
	const attempt = ++generation;
	if (lock) {
		known = false;
		failed = false;
		locked = true;
	}
	try {
		const next = await readAppLockStatus();
		if (attempt === generation) {
			status = next;
			locked = lock && status.enabled;
			known = true;
		}
		return next;
	} catch (error) {
		if (attempt === generation) {
			known = false;
			failed = true;
			locked = true;
		}
		throw error;
	}
}

export function noteAppLockChanged(next: AppLockStatus): void {
	generation++;
	status = next;
	known = true;
	failed = false;
	if (!next.enabled) locked = false;
}

export async function unlockWithBiometrics(): Promise<boolean> {
	if (prompting || !status.enabled || !status.biometrics || !locked)
		return false;
	prompting = true;
	try {
		await unlockAppWithBiometrics();
		locked = false;
		return true;
	} catch {
		return false;
	} finally {
		prompting = false;
	}
}

export function startAppLock(): () => void {
	if (watching) return () => {};
	watching = true;
	const onVisibility = () => {
		if (!known && document.visibilityState === "visible") {
			void refreshAppLock({ lock: true }).catch(() => {});
			return;
		}
		if (!status.enabled) return;
		if (document.visibilityState === "hidden") {
			locked = true;
			return;
		}
		locked = true;
		resume += 1;
	};
	document.addEventListener("visibilitychange", onVisibility);
	void refreshAppLock({ lock: true }).catch(() => {});
	return () => {
		document.removeEventListener("visibilitychange", onVisibility);
		watching = false;
	};
}

export async function unlockWithPin(
	pin: string,
): Promise<"ok" | "wrong" | "failed"> {
	try {
		await verifyAppPin(pin);
		locked = false;
		return "ok";
	} catch (error) {
		const reason = appLockFailure(error);
		return reason === "wrongPin" || reason === "invalidPin"
			? "wrong"
			: "failed";
	}
}
