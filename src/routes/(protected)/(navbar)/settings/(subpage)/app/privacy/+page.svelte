<script lang="ts">
	import Link from "#lib/components/ui/link/Link.svelte";
	import { t } from "#lib/i18n/index.ts";
	import PreferenceSwitchSetting from "../PreferenceSwitchSetting.svelte";
	import PrivateJournal from "./PrivateJournal.svelte";
	import QuietHours from "./QuietHours.svelte";
	import SavedTextsPrivacy from "./SavedTextsPrivacy.svelte";
</script>

<div class="space-y-1 px-1 pb-2">
	<h2 class="text-base font-semibold">
		{t("settings.app.profileVisibility.title")}
	</h2>
	<p class="text-sm text-muted-foreground">
		{t("settings.app.profileVisibility.description")}
	</p>
</div>
<PreferenceSwitchSetting
	preference="incognitoMode"
	title={t("settings.app.incognito.title")}
	description={t("settings.app.incognito.description")}
/>
<PreferenceSwitchSetting
	preference="stayOnline"
	title={t("settings.app.stayOnline.title")}
	description={t("settings.app.stayOnline.description")}
/>
<PreferenceSwitchSetting
	preference="revealMessageRead"
	title={t("settings.app.revealMessageRead.title")}
	description={t("settings.app.revealMessageRead.description")}
/>
<PreferenceSwitchSetting
	preference="revealProfileViews"
	title={t("settings.app.revealProfileViews.title")}
	description={t("settings.app.revealProfileViews.description")}
/>
<PreferenceSwitchSetting
	preference="giphyConsent"
	title={t("settings.app.giphy.title")}
	description={t("settings.app.giphy.description")}
/>

<QuietHours />
<SavedTextsPrivacy />

<PrivateJournal />

<nav class="flex flex-col gap-2 px-1 pt-3">
	<Link href="/settings/app/sexual-health"
		>{t("settings.app.sexualHealth.title")}</Link
	>
	<Link href="/settings/app/automation"
		>{t("settings.app.automation.title")}</Link
	>
	<Link href="/settings/app/backup">{t("settings.app.backup.title")}</Link>
</nav>
