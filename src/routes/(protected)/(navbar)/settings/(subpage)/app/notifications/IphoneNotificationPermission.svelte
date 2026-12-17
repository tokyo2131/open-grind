<script lang="ts">
	import { onMount } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import { t } from "#lib/i18n/index.ts";
	import { openNotificationSettings } from "#lib/push/index.ts";
	import { readIosNotificationPermission } from "#lib/push/permission-read.ts";
	import type { NotificationPermission } from "#lib/push/types.ts";

	let { permissionPending = false }: { permissionPending?: boolean } =
		$props();
	const epoch = accountEpoch();
	let wasPending = false;
	let active = $state(true);
	let attempt = 0;
	let reading = $state(false);
	let status = $state<NotificationPermission | null>(null);
	let settingsError = $state(false);
	let openingSettings = $state(false);
	const current = () => active && isAccountEpochCurrent(epoch);
	const message = $derived(
		status === null
			? "settings.notifications.iphonePermission.unknown"
			: status.granted
				? "settings.notifications.iphonePermission.allowed"
				: status.state === "denied"
					? "settings.notifications.iphonePermission.blocked"
					: "settings.notifications.iphonePermission.notGranted",
	);

	async function refresh() {
		if (!current() || document.visibilityState === "hidden") return;
		const read = ++attempt;
		reading = true;
		const result = await readIosNotificationPermission().catch(() => null);
		if (current() && read === attempt) {
			status = result;
			reading = false;
		}
	}

	async function openSettings() {
		if (!current() || openingSettings) return;
		settingsError = false;
		openingSettings = true;
		try {
			await openNotificationSettings();
		} catch {
			if (current()) settingsError = true;
		} finally {
			if (current()) openingSettings = false;
		}
	}

	$effect(() => {
		if (permissionPending) wasPending = true;
		else if (wasPending) {
			wasPending = false;
			void refresh();
		}
	});

	onMount(() => {
		function invalidate() {
			active = false;
			status = null;
			attempt++;
		}
		const release = registerAccountCache({ reset: invalidate });
		function foregroundChanged() {
			if (!current()) return;
			if (document.visibilityState === "visible") void refresh();
			else {
				attempt++;
				reading = false;
				status = null;
			}
		}
		document.addEventListener("visibilitychange", foregroundChanged);
		void refresh();
		return () => {
			document.removeEventListener("visibilitychange", foregroundChanged);
			release();
			invalidate();
		};
	});
</script>

{#if active}
	<section class="px-3 pb-2 text-sm text-muted-foreground">
		<h2 class="font-medium text-foreground">
			{t("settings.notifications.iphonePermission.title")}
		</h2>
		<p aria-live="polite">{t(message)}</p>
		<p>{t("settings.notifications.iphonePermission.notDelivery")}</p>
		{#if status === null}
			<button
				type="button"
				class="min-h-11 text-primary aria-disabled:opacity-50"
				aria-disabled={reading || permissionPending}
				onclick={() => {
					if (!reading && !permissionPending) void refresh();
				}}
			>
				{t("settings.notifications.capability.retry")}
			</button>
		{:else if status.state === "denied" && !status.granted}
			<button
				type="button"
				class="min-h-11 text-primary"
				disabled={openingSettings}
				onclick={() => void openSettings()}
			>
				{t("settings.notifications.iphonePermission.open")}
			</button>
			{#if settingsError}
				<p role="status">
					{t("settings.notifications.iphonePermission.openFailed")}
				</p>
			{/if}
		{/if}
	</section>
{/if}
