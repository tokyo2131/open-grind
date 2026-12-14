<script lang="ts">
	import { t } from "#lib/i18n/index.ts";
	import { incognitoMode } from "#lib/app-data/incognito";
	import { setPreferences } from "#lib/app-data/preferences.svelte.ts";
	import PreferenceSwitchSetting from "../PreferenceSwitchSetting.svelte";

	function toggle(enabled: boolean) {
		$incognitoMode = enabled;
		void setPreferences({ incognitoMode: enabled });
	}
</script>

<PreferenceSwitchSetting
	preference="incognitoMode"
	title="Incognito Mode"
	description="Hide your presence and activity while active."
	checked={$incognitoMode}
	onchange={(e) => toggle(e.currentTarget.checked)}
/>