import { getCurrentWindow } from "@tauri-apps/api/window";
import { goto } from "$app/navigation";

import {
	accountEpoch,
	isAccountEpochCurrent,
} from "#lib/api/account-caches.ts";
import { registerPushToken } from "#lib/api/settings/account.ts";
import { onSignOut } from "#lib/api/sign-out.ts";
import { isDesktopPlatform } from "#lib/platform/os.ts";
import { loadNotificationCategories } from "./categories.svelte";
import { watchChatWithdrawals } from "./chat-withdrawals";
import { routeForDeeplink } from "./deeplink";
import { fastDeliveryDead } from "./delivery-dead";
import {
	fallBackToSlow,
	recoverRelay,
	relaySetupReached,
} from "./delivery.svelte";
import {
	currentFastSource,
	fastModeOptions,
	inFastMode,
	mintPushToken,
	notificationsEnabled,
	pushAvailableHere,
	registerRelay,
	takePushDeeplink,
	watchPush,
} from "./index";
import { deliversThroughHelperOnIos } from "./ios-delivery.svelte";
import { reconcileNotifications } from "./notifications.svelte";
import { whileOpeningPushDeeplink } from "./opening-deeplink";
import { recheckReadsWhileAway, resyncWhileShown } from "./read-sync";
import {
	forgetFastAddonRegistration,
	forgetRelayRegistration,
} from "./teardown";

let reopenPushRoute: (() => Promise<void>) | undefined;

export function resumePushDeeplink(): Promise<void> {
	return reopenPushRoute?.() ?? Promise.resolve();
}

export async function startPushWatch({
	mayOpen = () => true,
}: { mayOpen?: () => boolean } = {}): Promise<void> {
	const openPendingDeeplink = createPushOpener(mayOpen);
	reopenPushRoute = openPendingDeeplink;
	if (deliversThroughHelperOnIos()) {
		await watchPush(({ deeplinkPending, tokenChanged, setupStage }) => {
			if (deeplinkPending) void openPendingDeeplink();
			if (tokenChanged) void syncPushToken({ rotated: true });
			if (setupStage !== null) relaySetupReached(setupStage);
		});
		await openPendingDeeplink();
		return;
	}
	if (!pushAvailableHere()) return;
	onSignOut(releaseRegistration);
	await watchChatWithdrawals();
	await watchPush(({ deeplinkPending, tokenChanged, setupStage }) => {
		if (deeplinkPending) void openPendingDeeplink();
		if (tokenChanged) void syncPushToken({ rotated: true });
		if (setupStage !== null) relaySetupReached(setupStage);
	});
	await openPendingDeeplink();
	await reconcileNotifications();
	await loadNotificationCategories();
	await syncPushToken({ rotated: false });
	if (!isDesktopPlatform()) return;
	await recheckWhenFocused();
	recheckReadsWhileAway();
}

function recheckWhenFocused(): Promise<() => void> {
	return getCurrentWindow().onFocusChanged(({ payload: focused }) => {
		if (!focused) return;
		void reconcileNotifications();
		void loadNotificationCategories();
		void resyncWhileShown();
	});
}

async function releaseRegistration(): Promise<void> {
	if (fastModeOptions().includes("relay")) await forgetRelayRegistration();
	if (!(await notificationsEnabled().catch(() => false))) return;
	if ((await currentFastSource().catch(() => null)) === "addon")
		await forgetFastAddonRegistration();
}

function createPushOpener(mayOpen: () => boolean) {
	let queued = Promise.resolve();
	let held: { owner: number; route: string } | null = null;
	return () => {
		if (!mayOpen()) return Promise.resolve();
		const owner = accountEpoch();
		const next = queued.then(async () => {
			if (!isAccountEpochCurrent(owner) || !mayOpen()) return;
			await whileOpeningPushDeeplink(async () => {
				const deeplink = await takePushDeeplink().catch(() => null);
				if (!isAccountEpochCurrent(owner)) {
					if (held?.owner === owner) held = null;
					return;
				}
				const fromNative =
					deeplink === null ? null : routeForDeeplink(deeplink);
				const route =
					fromNative ?? (held?.owner === owner ? held.route : null);
				held = null;
				if (!route) return;
				if (!mayOpen()) {
					held = { owner, route };
					return;
				}
				await goto(route).catch((error: unknown) => {
					console.error(
						"Failed to open the push notification",
						error,
					);
				});
			});
		});
		queued = next.catch(() => {});
		return next;
	};
}

async function syncPushToken({ rotated }: { rotated: boolean }): Promise<void> {
	const owner = accountEpoch();
	const current = () => isAccountEpochCurrent(owner);
	if (!(await notificationsEnabled().catch(() => false)) || !current())
		return;
	if (!(await inFastMode()) || !current()) return;
	const source = await currentFastSource().catch(() => null);
	if (!current()) return;
	switch (source) {
		case "addon":
			await syncAddonToken({ rotated, current });
			return;
		case "relay":
			await syncRelayToken(current);
			return;
		case null:
			return;
	}
}

async function syncAddonToken({
	rotated,
	current,
}: {
	rotated: boolean;
	current: () => boolean;
}): Promise<void> {
	try {
		const token = await mintPushToken();
		if (current()) await registerPushToken(token);
	} catch (error) {
		if (!current()) return;
		console.error("Failed to register the push token", error);
		if ((rotated || (await fastDeliveryDead(error))) && current())
			await fallBackToSlow({ error });
	}
}

async function syncRelayToken(current: () => boolean): Promise<void> {
	try {
		await registerRelay();
	} catch (error) {
		if (!current()) return;
		console.error("Failed to register the push server token", error);
		await recoverRelay(error);
	}
}
