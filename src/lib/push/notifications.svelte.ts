import {
	accountEpoch,
	isAccountEpochCurrent,
	registerAccountCache,
} from "#lib/api/account-caches.ts";
import { showErrorToast } from "#lib/api/error-toast.ts";
import { registerPushToken } from "#lib/api/settings/account.ts";
import {
	getPreferences,
	setPreferences,
} from "#lib/app-data/preferences.svelte.ts";
import { t } from "#lib/i18n/index.ts";
import { looksLikeIos } from "#lib/platform/os.ts";
import { addonGone } from "./delivery-dead";
import {
	dismissRelayConsent,
	fallBackToSlow,
	freshPushToken,
	maintainRelayDelivery,
	readFastSource,
	recoverRelay,
} from "./delivery.svelte";
import { pushFailures } from "./error-copy";
import {
	addonReady,
	currentFastSource,
	currentMode,
	fastModeOptions,
	inFastMode,
	notificationPermission,
	openNotificationSettings,
	playServicesAvailable,
	pushAvailableHere,
	pushServer,
	registerRelay,
	requestNotificationPermission,
	setMode,
	setNotificationsEnabled,
} from "./index";
import { busy, notificationState } from "./notification-state.svelte";
import { readIosNotificationPermission } from "./permission-read";
import { stopNotifications } from "./teardown";

let reconciling: Promise<void> | null = null;
let settingsTripOwner: number | null = null;
let toggleOwner: number | null = null;

registerAccountCache({
	reset: () => {
		settingsTripOwner = null;
		reconciling = null;
		if (toggleOwner === null) return;
		toggleOwner = null;
		notificationState.permissionPending = false;
		notificationState.phase = "idle";
	},
});

export function reconcileNotifications(): Promise<void> {
	if (reconciling !== null) return reconciling;
	const pending = reconcile(accountEpoch()).finally(() => {
		if (reconciling === pending) reconciling = null;
	});
	reconciling = pending;
	return pending;
}

export async function toggleNotifications(enabled: boolean): Promise<void> {
	if (busy()) return;
	const epoch = accountEpoch();
	toggleOwner = epoch;
	if (looksLikeIos()) settingsTripOwner = null;
	if (enabled) notificationState.permissionPending = true;
	else notificationState.phase = "working";
	await reconciling;
	if (!isAccountEpochCurrent(epoch)) return;
	if (enabled) await turnNotificationsOn(epoch);
	else await turnNotificationsOff(epoch);
}

async function reconcile(epoch: number): Promise<void> {
	if (!pushAvailableHere() || busy()) return;
	const ios = looksLikeIos();
	const returningFromSettings = settingsTripOwner === epoch;
	if (!ios) settingsTripOwner = null;
	const mode = await currentMode().catch(() => notificationState.mode);
	if (!isAccountEpochCurrent(epoch)) return;
	notificationState.mode = mode;
	await refreshFastSource(epoch);
	if (!isAccountEpochCurrent(epoch)) return;
	const stored =
		(await getPreferences().catch(() => null))?.notificationsEnabled ===
		true;
	if (!isAccountEpochCurrent(epoch)) return;
	const permission = await (
		ios ? readIosNotificationPermission() : notificationPermission()
	).catch(() => null);
	if (!isAccountEpochCurrent(epoch)) return;
	if (ios) {
		// A new explicit action outranks this background snapshot. An unavailable
		// reading is not a refusal and does not consume the user's Settings trip.
		if (busy() || permission === null) return;
		settingsTripOwner = null;
	}
	if (!stored && returningFromSettings && permission?.granted) {
		await turningOn(epoch, () => armNotifications(epoch));
		return;
	}
	if (stored && permission?.granted === false) {
		dismissRelayConsent();
		await stopNotifications().catch(() => {});
		if (isAccountEpochCurrent(epoch)) await readDelivery(epoch);
		return;
	}
	await setNotificationsEnabled(stored).catch(() => {});
	if (!stored || !isAccountEpochCurrent(epoch)) return;
	if (notificationState.mode === "fast") await checkFastDelivery(epoch);
	else if (fastModeOptions().includes("relay"))
		await maintainRelayDelivery({ followBreaks: false });
}

async function readDelivery(epoch: number): Promise<void> {
	const mode = await currentMode().catch(() => notificationState.mode);
	if (!isAccountEpochCurrent(epoch)) return;
	notificationState.mode = mode;
	await readFastSource();
}

async function refreshFastSource(epoch: number): Promise<void> {
	if (fastModeOptions().length === 0) return;
	const [source, playServices, server] = await Promise.all([
		currentFastSource().catch(() => undefined),
		playServicesAvailable().catch(() => notificationState.playServices),
		pushServer().catch(() => notificationState.pushServer),
	]);
	if (!isAccountEpochCurrent(epoch)) return;
	notificationState.playServices = playServices;
	notificationState.pushServer = server;
	if (source === undefined) return;
	notificationState.fastSource = source;
	if (source === null && notificationState.mode === "fast")
		await dropUnconfiguredFastMode(epoch);
}

async function dropUnconfiguredFastMode(epoch: number): Promise<void> {
	try {
		await setMode("slow");
	} catch (error) {
		console.error("Failed to leave Fast Mode without a source", error);
		return;
	}
	if (isAccountEpochCurrent(epoch)) notificationState.mode = "slow";
}

async function checkFastDelivery(epoch: number): Promise<void> {
	switch (notificationState.fastSource) {
		case "addon":
			await addonReady().catch(async (error: unknown) => {
				if (isAccountEpochCurrent(epoch) && addonGone(error))
					await fallBackToSlow({ error });
			});
			return;
		case "relay":
			await maintainRelayDelivery({ followBreaks: true });
			return;
		case null:
			return;
	}
}

async function turnNotificationsOn(epoch: number): Promise<void> {
	await turningOn(epoch, async () => {
		const initial = looksLikeIos()
			? await readIosNotificationPermission().catch((error: unknown) => {
					if (isAccountEpochCurrent(epoch))
						showErrorToast({
							label: t(pushFailures.enable),
							error,
						});
					return null;
				})
			: await notificationPermission();
		if (!initial || !isAccountEpochCurrent(epoch)) return;
		if (initial.state === "denied") {
			await openNotificationSettings();
			if (isAccountEpochCurrent(epoch)) settingsTripOwner = epoch;
			return;
		}
		const granted = (await requestNotificationPermission()).granted;
		if (granted && isAccountEpochCurrent(epoch))
			await armNotifications(epoch);
	});
}

async function turningOn(
	epoch: number,
	steps: () => Promise<void>,
): Promise<void> {
	toggleOwner = epoch;
	notificationState.permissionPending = true;
	try {
		await steps();
	} catch (error) {
		if (!isAccountEpochCurrent(epoch)) return;
		await setNotificationsEnabled(false).catch(() => {});
		if (isAccountEpochCurrent(epoch))
			showErrorToast({ label: t(pushFailures.enable), error });
	} finally {
		if (toggleOwner === epoch && isAccountEpochCurrent(epoch)) {
			toggleOwner = null;
			notificationState.permissionPending = false;
		}
	}
}

async function armNotifications(epoch: number): Promise<void> {
	if (!isAccountEpochCurrent(epoch)) return;
	await setNotificationsEnabled(true);
	if (!isAccountEpochCurrent(epoch)) return;
	await setPreferences({ notificationsEnabled: true });
	if (
		!isAccountEpochCurrent(epoch) ||
		!(await inFastMode()) ||
		!isAccountEpochCurrent(epoch)
	)
		return;
	const source = await readFastSource();
	if (!isAccountEpochCurrent(epoch)) return;
	switch (source) {
		case "addon":
			await armAddonDelivery(epoch);
			return;
		case "relay":
			await armRelayDelivery(epoch);
			return;
		case null:
			return;
	}
}

async function armAddonDelivery(epoch: number): Promise<void> {
	try {
		const fresh = await freshPushToken();
		if (isAccountEpochCurrent(epoch)) await registerPushToken(fresh);
	} catch (error) {
		if (isAccountEpochCurrent(epoch)) await fallBackToSlow({ error });
	}
}

async function armRelayDelivery(epoch: number): Promise<void> {
	try {
		await registerRelay();
	} catch (error) {
		if (!isAccountEpochCurrent(epoch)) return;
		const recovered = await recoverRelay(error);
		if (!recovered && isAccountEpochCurrent(epoch))
			await fallBackToSlow({ error });
	}
}

async function turnNotificationsOff(epoch: number): Promise<void> {
	notificationState.phase = "working";
	try {
		await stopNotifications();
		if (isAccountEpochCurrent(epoch)) await readDelivery(epoch);
	} catch (error) {
		if (isAccountEpochCurrent(epoch))
			showErrorToast({ label: t(pushFailures.disable), error });
	} finally {
		if (toggleOwner === epoch && isAccountEpochCurrent(epoch)) {
			toggleOwner = null;
			notificationState.phase = "idle";
		}
	}
}
