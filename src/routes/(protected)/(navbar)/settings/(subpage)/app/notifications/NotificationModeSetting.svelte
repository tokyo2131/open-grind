<script lang="ts">
	import { onMount, untrack } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import RadioMark from "#lib/components/shared/RadioMark.svelte";
	import { Badge } from "#lib/components/ui/badge/index.ts";
	import * as Item from "#lib/components/ui/item/index.ts";
	import { Spinner } from "#lib/components/ui/spinner/index.ts";
	import { type PlainMessageKey, t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { selectDelivery } from "#lib/push/delivery.svelte.ts";
	import {
		fastModeOptions,
		registerRelay,
		relayStatus,
	} from "#lib/push/index.ts";
	import {
		notificationSettings,
		offersSlowMode,
	} from "#lib/push/notification-state.svelte.ts";
	import {
		RELAY_RECONNECTED_KEY,
		relayConnectionKey,
		relayEnrolmentKey,
		relayReconnectKey,
	} from "#lib/push/relay-reconnect.ts";
	import { RovingFocusState } from "#lib/util/roving-focus-state.svelte.ts";
	import { cn } from "#lib/util/utils.ts";
	import type { DeliveryOption } from "#lib/push/types.ts";
	import PushAddonAlert from "./PushAddonAlert.svelte";
	import RelayConsentSheet from "./RelayConsentSheet.svelte";

	const host = $derived(notificationSettings.pushServer?.host ?? "");
	const independent = $derived(
		currentPlatform() === "ios" &&
			host !== "" &&
			host !== "push.opengrind.org",
	);

	const platformCopy = $derived.by(
		(): { relayTitle: string; relayDescription: PlainMessageKey } => {
			switch (currentPlatform()) {
				case "ios":
					return {
						relayTitle: host,
						relayDescription:
							"settings.notifications.mode.relay.apple.description",
					};
				case "android":
				case "linux":
				case "macos":
				case "windows":
					return {
						relayTitle: t(
							"settings.notifications.mode.relay.title",
							{ host },
						),
						relayDescription:
							"settings.notifications.mode.relay.description",
					};
			}
		},
	);

	const descriptionKeys = $derived({
		addon: "settings.notifications.mode.addon.description",
		relay: platformCopy.relayDescription,
		slow: "settings.notifications.mode.slow.description",
	} as const satisfies Record<DeliveryOption, PlainMessageKey>);

	const options = $derived<DeliveryOption[]>([
		...fastModeOptions().filter((source) =>
			source === "addon"
				? notificationSettings.playServices !== false
				: notificationSettings.pushServer !== null,
		),
		...(offersSlowMode() ? (["slow"] as const) : []),
	]);

	const titles = $derived<Record<DeliveryOption, string>>({
		addon: t("settings.notifications.mode.addon.title"),
		relay: platformCopy.relayTitle,
		slow: t("settings.notifications.mode.slow.title"),
	});

	const roving = new RovingFocusState({
		keys: () => options,
		orientation: "vertical",
		wrap: "loop",
		restingKey: () => notificationSettings.delivery,
	});

	const locked = $derived(
		notificationSettings.busy || !notificationSettings.enabled,
	);

	const ownerEpoch = accountEpoch();
	let activeAccount = $state(true);
	const relayScope = $derived(
		activeAccount &&
			independent &&
			notificationSettings.enabled &&
			notificationSettings.delivery === "relay"
			? host
			: null,
	);
	let enrolment = $state<PlainMessageKey | null>(null);
	let connection = $state<PlainMessageKey | null>(null);
	let enrolmentRead = 0;
	let reconnectAttempt = 0;
	let reauthenticating = $state(false);
	let relayAuthStatus = $state<PlainMessageKey | null>(null);

	function scopeIsCurrent(expected: string): boolean {
		return isAccountEpochCurrent(ownerEpoch) && relayScope === expected;
	}

	function resetRelayStatus(): void {
		enrolmentRead++;
		reconnectAttempt++;
		enrolment = null;
		connection = null;
		relayAuthStatus = null;
		reauthenticating = false;
	}

	async function readEnrolment(expected: string): Promise<void> {
		const attempt = ++enrolmentRead;
		enrolment = null;
		connection = null;
		const status = await relayStatus().catch(() => null);
		if (attempt === enrolmentRead && scopeIsCurrent(expected)) {
			enrolment = relayEnrolmentKey(status);
			connection = relayConnectionKey(status);
		}
	}

	$effect(() => {
		const scope = relayScope;
		untrack(() => {
			resetRelayStatus();
			if (scope !== null) void readEnrolment(scope);
		});
	});

	onMount(() => {
		const release = registerAccountCache({
			reset: () => {
				activeAccount = false;
				resetRelayStatus();
			},
		});
		const visibilityChanged = () => {
			if (document.visibilityState !== "visible") {
				resetRelayStatus();
				return;
			}
			const scope = relayScope;
			if (scope !== null && scopeIsCurrent(scope))
				void readEnrolment(scope);
		};
		document.addEventListener("visibilitychange", visibilityChanged);
		return () => {
			document.removeEventListener("visibilitychange", visibilityChanged);
			release();
			resetRelayStatus();
		};
	});

	async function reauthenticate(): Promise<void> {
		const scope = relayScope;
		if (
			scope === null ||
			reauthenticating ||
			locked ||
			!scopeIsCurrent(scope)
		)
			return;
		const attempt = ++reconnectAttempt;
		const stillCurrent = () =>
			attempt === reconnectAttempt && scopeIsCurrent(scope);
		reauthenticating = true;
		relayAuthStatus = null;
		try {
			await registerRelay();
			if (stillCurrent()) relayAuthStatus = RELAY_RECONNECTED_KEY;
		} catch (error) {
			if (stillCurrent()) relayAuthStatus = relayReconnectKey(error);
		} finally {
			if (stillCurrent()) {
				reauthenticating = false;
				void readEnrolment(scope);
			}
		}
	}

	function focusSelectedOption(event: Event): void {
		event.preventDefault();
		void roving.focus();
	}
</script>

<div
	role="listbox"
	aria-label={t("settings.notifications.mode.a11y.group")}
	data-disabled={locked ? "" : undefined}
	class="flex w-full flex-col overflow-hidden rounded-2xl border border-border transition-opacity data-disabled:opacity-60"
	{@attach roving.container}
>
	{#each options as option (option)}
		{@const enabling = notificationSettings.enabling === option}
		{@const selected = notificationSettings.delivery === option}
		<button
			type="button"
			role="option"
			aria-selected={selected}
			aria-disabled={locked}
			aria-busy={enabling}
			class={cn(
				Item.itemVariants(),
				"items-start rounded-none border-0 text-left -outline-offset-2 not-first:border-t not-first:border-border first:rounded-t-[inherit] last:rounded-b-[inherit]",
			)}
			onclick={() => {
				if (!locked) void selectDelivery(option);
			}}
			{@attach roving.item(option)}
		>
			<Item.Content>
				<Item.Title>
					{titles[option]}
					{#if option === "addon" || (option === "relay" && notificationSettings.playServices === false)}
						<Badge
							variant="secondary"
							class="font-normal text-primary"
						>
							{t("settings.notifications.mode.recommended")}
						</Badge>
					{/if}
				</Item.Title>
				<Item.Description class="line-clamp-none text-wrap">
					{#if independent && option === "relay"}
						{t(
							"settings.notifications.mode.relay.apple.privateDescription",
						)}
					{:else if option === "relay" && notificationSettings.pushServer?.official === false}
						{t(
							"settings.notifications.mode.relay.selfHostedDescription",
						)}
					{:else}
						{t(descriptionKeys[option])}
					{/if}
				</Item.Description>
			</Item.Content>
			<Item.Actions class="self-start pt-0.5">
				{#if enabling}
					<Spinner aria-hidden="true" />
				{:else}
					<RadioMark checked={selected} />
				{/if}
			</Item.Actions>
		</button>
	{/each}
</div>
{#if independent && notificationSettings.delivery === "relay"}
	<button
		type="button"
		class="mt-2 flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-primary"
		disabled={relayScope === null || locked || reauthenticating}
		onclick={() => void reauthenticate()}
	>
		{#if reauthenticating}<Spinner aria-hidden="true" />{/if}
		{t("settings.notifications.mode.relay.apple.reconnect")}
	</button>
	{#if relayAuthStatus}<p
			role="status"
			class="px-3 text-sm text-muted-foreground"
		>
			{t(relayAuthStatus)}
		</p>{/if}
	{#if connection}<p
			data-slot="relay-connection"
			class="px-3 pt-1 text-sm text-muted-foreground"
		>
			{t(connection)}
		</p>{/if}
	{#if enrolment}<p
			data-slot="relay-enrolment"
			class="px-3 pt-1 text-sm text-muted-foreground"
		>
			{t(enrolment)}
		</p>{/if}
{/if}
<PushAddonAlert onCloseAutoFocus={focusSelectedOption} />
<RelayConsentSheet onCloseAutoFocus={focusSelectedOption} />
