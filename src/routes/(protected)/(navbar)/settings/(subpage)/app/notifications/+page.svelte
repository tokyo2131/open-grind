<script lang="ts">
	import { onMount } from "svelte";

	import { t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { type HelperState, helperState } from "#lib/push/helper.ts";
	import { pushAvailableHere } from "#lib/push/index.ts";
	import {
		hydrateIosDelivery,
		iosDeliveryStatus,
	} from "#lib/push/ios-delivery.svelte.ts";
	import {
		notificationSettings,
		offersDeliveryModes,
	} from "#lib/push/notification-state.svelte.ts";
	import HelperFastModeSetting from "./HelperFastModeSetting.svelte";
	import IphoneNotificationPermission from "./IphoneNotificationPermission.svelte";
	import NotificationCategoriesSetting from "./NotificationCategoriesSetting.svelte";
	import NotificationDeliveryStatus from "./NotificationDeliveryStatus.svelte";
	import NotificationMasterSetting from "./NotificationMasterSetting.svelte";
	import NotificationModeSetting from "./NotificationModeSetting.svelte";
	import PrivatePushTest from "./PrivatePushTest.svelte";

	const ios = $derived(currentPlatform() === "ios");
	const delivery = $derived(iosDeliveryStatus());
	const helperStateHere = $derived(
		ios && delivery === "helper"
			? helperState().catch((): HelperState => "notApplicable")
			: Promise.resolve<HelperState>("notApplicable"),
	);

	onMount(() => {
		if (ios && delivery === "idle") void hydrateIosDelivery();
	});
</script>

{#if pushAvailableHere()}
	<NotificationMasterSetting />
	{#if currentPlatform() === "ios"}
		<IphoneNotificationPermission
			permissionPending={notificationSettings.permissionPending}
		/>
		<NotificationDeliveryStatus />
	{/if}
	{#if offersDeliveryModes()}
		<NotificationModeSetting />
	{/if}
	<NotificationCategoriesSetting />
{:else if ios && (delivery === "idle" || delivery === "loading" || delivery === "failed")}
	<section class="px-3 pb-2 text-sm text-muted-foreground">
		<p role="status">
			{t(
				delivery === "failed"
					? "settings.notifications.capability.failed"
					: "settings.notifications.capability.loading",
			)}
		</p>
		{#if delivery === "failed"}
			<button
				type="button"
				class="min-h-11 text-primary"
				onclick={() => void hydrateIosDelivery()}
			>
				{t("settings.notifications.capability.retry")}
			</button>
		{/if}
	</section>
{:else}
	{#await helperStateHere then stateHere}
		{#if stateHere === "notApplicable"}
			<p
				class="fixed inset-y-0 inset-x-safe-4 m-auto size-fit text-center text-sm text-balance text-muted-foreground"
			>
				{t("settings.notifications.unsupported")}
			</p>
		{:else}
			<HelperFastModeSetting initialState={stateHere} />
		{/if}
	{/await}
{/if}

<PrivatePushTest />
