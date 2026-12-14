<script lang="ts">
	import { t } from "#lib/i18n/index.ts";
	import PreferenceSwitchSetting from "../PreferenceSwitchSetting.svelte";
	import { setPreferences } from "#lib/app-data/preferences.svelte.ts";
	import { incognitoMode } from "#lib/app-data/incognito";

	function toggle(enabled: boolean) {
		$incognitoMode = enabled;
		void setPreferences({ incognitoMode: enabled });
	}
</script>

<div class="flex flex-col items-center justify-center mt-6">
	<PreferenceSwitchSetting
		preference="incognitoMode"
		title="Incognito Mode"
		description="Hide your presence and activity while active."
		checked={$incognitoMode}
		onchange={(e) => toggle(e.currentTarget.checked)}
	/>
</div>