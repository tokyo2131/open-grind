<script lang="ts">
	import { onMount } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import { t } from "#lib/i18n/index.ts";
	import { deliveredNotificationCount } from "#lib/push/index.ts";

	const epoch = accountEpoch();
	let active = $state(true);
	let attempt = 0;
	let reading = $state(false);
	let shown = $state<boolean | null>(null);
	const current = () => active && isAccountEpochCurrent(epoch);
	const message = $derived(
		shown === null
			? "settings.notifications.delivery.unknown"
			: shown
				? "settings.notifications.delivery.shown"
				: "settings.notifications.delivery.none",
	);

	async function refresh() {
		if (!current() || document.visibilityState === "hidden") return;
		const read = ++attempt;
		reading = true;
		const result = await deliveredNotificationCount().catch(() => null);
		if (current() && read === attempt) {
			shown = result === null ? null : result > 0;
			reading = false;
		}
	}

	onMount(() => {
		function invalidate() {
			active = false;
			shown = null;
			attempt++;
		}
		const release = registerAccountCache({ reset: invalidate });
		function foregroundChanged() {
			if (!current()) return;
			if (document.visibilityState === "visible") void refresh();
			else {
				attempt++;
				reading = false;
				shown = null;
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
	<section
		class="px-3 pb-2 text-sm text-muted-foreground"
		data-slot="notification-delivery"
	>
		<h2 class="font-medium text-foreground">
			{t("settings.notifications.delivery.title")}
		</h2>
		<p aria-live="polite">{t(message)}</p>
		{#if shown === null}
			<button
				type="button"
				class="min-h-11 text-primary aria-disabled:opacity-50"
				aria-disabled={reading}
				onclick={() => {
					if (!reading) void refresh();
				}}
			>
				{t("settings.notifications.delivery.retry")}
			</button>
		{/if}
	</section>
{/if}
