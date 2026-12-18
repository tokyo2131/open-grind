<script lang="ts">
	import SubpageScreen from "#lib/components/shared/SubpageScreen.svelte";
	import { looksLikeIos } from "#lib/platform/os.ts";
	import { SETTINGS, settingsSubpages } from "./subpage-routes";

	let { children }: import("./$types").LayoutProps = $props();
</script>

<SubpageScreen routes={settingsSubpages} parent={SETTINGS}>
	<!-- Every settings subpage's top-level rows join one iOS grouped list. -->
	<div class="contents" data-ios-list={looksLikeIos() || undefined}>
		{@render children?.()}
	</div>
</SubpageScreen>
