<script lang="ts">
	import { t } from "#lib/i18n/index.ts";
	import PreferenceSwitchSetting from "../PreferenceSwitchSetting.svelte";
	import PortableBackup from "./PortableBackup.svelte";
	import PrivateJournal from "./PrivateJournal.svelte";
	import QuickRepliesSettings from "./QuickRepliesSettings.svelte";
	import QuietHours from "./QuietHours.svelte";
	import ReplyRulesSettings from "./ReplyRulesSettings.svelte";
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

<QuickRepliesSettings />

<PortableBackup />

<ReplyRulesSettings />
