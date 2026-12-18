import {
	APP_LOCK_OFF,
	appLockFailure,
	type AppLockStatus,
	appLockWaitSeconds,
	readAppLockStatus,
	unlockAppWithBiometrics,
	verifyAppPin,
} from "./app-lock";

let status = $state<AppLockStatus>(APP_LOCK_OFF);
let locked = $state(true);
let known = $state(false);
let failed = $state(false);
let generation = 0;
let suspension = 0;
let resume = $state(0);
let prompting = false;
let watching = false;
let lockedUntil = $state(0);

export type PinUnlock =
	| { outcome: "ok"; wait: 0 }
	| { outcome: "wrong"; wait: 0 }
	| { outcome: "failed"; wait: 0 }
	| { outcome: "lockedOut"; wait: number };

function holdLockout(seconds: number): void {
	lockedUntil = seconds > 0 ? Date.now() + seconds * 1000 : 0;
}

/** Epoch ms until which the native lock refuses PINs; 0 when it does not. */
export function appLockLockedUntil(): number {
	return lockedUntil;
}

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
			holdLockout(next.lockoutSeconds);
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
	const activeSuspension = suspension;
	try {
		await unlockAppWithBiometrics();
		if (activeSuspension !== suspension || document.hidden) return false;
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
			suspension++;
			locked = true;
			return;
		}
		locked = true;
		resume += 1;
	};
	const onNativeResume = () => {
		if (status.enabled && !locked) {
			suspension++;
			locked = true;
			resume++;
		}
	};
	document.addEventListener("visibilitychange", onVisibility);
	window.addEventListener("nightgilt-native-resume", onNativeResume);
	void refreshAppLock({ lock: true }).catch(() => {});
	return () => {
		document.removeEventListener("visibilitychange", onVisibility);
		window.removeEventListener("nightgilt-native-resume", onNativeResume);
		watching = false;
	};
}

export async function unlockWithPin(pin: string): Promise<PinUnlock> {
	const activeSuspension = suspension;
	try {
		await verifyAppPin(pin);
		if (activeSuspension !== suspension || document.hidden)
			return { outcome: "failed", wait: 0 };
		locked = false;
		holdLockout(0);
		return { outcome: "ok", wait: 0 };
	} catch (error) {
		const reason = appLockFailure(error);
		if (reason === "lockedOut") {
			const wait = appLockWaitSeconds(error);
			holdLockout(wait);
			return { outcome: "lockedOut", wait };
		}
		return reason === "wrongPin" || reason === "invalidPin"
			? { outcome: "wrong", wait: 0 }
			: { outcome: "failed", wait: 0 };
	}
}
