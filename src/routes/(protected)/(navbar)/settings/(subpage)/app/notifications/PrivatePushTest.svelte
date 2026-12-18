<script lang="ts">
	import { onMount } from "svelte";

	import { type PlainMessageKey, t } from "#lib/i18n/index.ts";
	import { requestOpenAppSettings } from "#lib/platform/app-settings.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import {
		preparePrivatePushTest,
		privatePushTestAvailable,
	} from "./private-push-test.ts";

	let privateTestAvailable = $state(false);
	let privateTestBusy = $state(false);
	let privateTestError = $state<PlainMessageKey | null>(null);
	let privateTestPrepared = $state(false);
	let settingsBusy = $state(false);
	let settingsOpenFailed = $state(false);

	async function openNotificationSettings() {
		if (settingsBusy || privateTestBusy) return;
		settingsBusy = true;
		settingsOpenFailed = false;
		try {
			await requestOpenAppSettings();
		} catch {
			settingsOpenFailed = true;
		} finally {
			settingsBusy = false;
		}
	}

	onMount(() => {
		if (currentPlatform() !== "ios") return;
		let active = true;
		void privatePushTestAvailable()
			.then((available) => {
				if (active) privateTestAvailable = available;
			})
			.catch(() => {});
		return () => {
			active = false;
		};
	});

	async function startPrivateTest() {
		if (!privateTestAvailable || privateTestBusy || settingsBusy) return;
		privateTestBusy = true;
		settingsOpenFailed = false;
		privateTestError = null;
		privateTestPrepared = false;
		try {
			await preparePrivatePushTest();
			privateTestPrepared = true;
		} catch (error) {
			// Render only known, translated messages, never an arbitrary IPC rejection.
			switch (error) {
				case "Allow Nightgilt notifications in iPhone Settings, then try again.":
					privateTestError =
						"settings.notifications.privateTest.permissionDenied";
					break;
				case "Apple did not return a device token. Keep Nightgilt open and retry.":
					privateTestError =
						"settings.notifications.privateTest.noToken";
					break;
				default:
					privateTestError =
						"settings.notifications.privateTest.failed";
			}
		} finally {
			privateTestBusy = false;
		}
	}
</script>

{#if privateTestAvailable}
	<section
		class="my-3 grid gap-3 rounded-xl bg-card p-4"
		aria-label={t("settings.notifications.privateTest.label")}
	>
		<h2 class="font-semibold">
			{t("settings.notifications.privateTest.title")}
		</h2>
		<p class="text-sm text-muted-foreground">
			{t("settings.notifications.privateTest.description")}
		</p>
		<button
			type="button"
			class="min-h-11 w-full rounded-lg bg-secondary px-4 text-sm font-medium text-secondary-foreground disabled:opacity-50"
			disabled={privateTestBusy || settingsBusy}
			onclick={() => void startPrivateTest()}
		>
			{privateTestBusy
				? t("settings.notifications.privateTest.requesting")
				: t("settings.notifications.privateTest.prepare")}
		</button>
		{#if privateTestPrepared}
			<p role="status" class="text-sm text-muted-foreground">
				{t("settings.notifications.privateTest.prepared")}
			</p>
		{/if}
		{#if privateTestError}
			<p role="alert" class="text-sm">{t(privateTestError)}</p>
		{/if}
		{#if privateTestError === "settings.notifications.privateTest.permissionDenied"}
			<button
				type="button"
				class="min-h-11 w-full rounded-lg bg-secondary px-4 text-sm font-medium text-secondary-foreground disabled:opacity-50"
				disabled={settingsBusy}
				onclick={() => void openNotificationSettings()}
			>
				{t("settings.notifications.privateTest.openSettings")}
			</button>
			{#if settingsOpenFailed}
				<p role="alert" class="text-sm">
					{t("settings.notifications.privateTest.openSettingsFailed")}
				</p>
			{/if}
		{/if}
	</section>
{/if}
