<script lang="ts">
	import { t } from "#lib/i18n/index.ts";
	import PreferenceSwitchSetting from "../PreferenceSwitchSetting.svelte";
</script>

<PreferenceSwitchSetting
	preference="incognitoMode"
	title={t("settings.app.incognito.title")}
	description={t("settings.app.incognito.description")}
/>
