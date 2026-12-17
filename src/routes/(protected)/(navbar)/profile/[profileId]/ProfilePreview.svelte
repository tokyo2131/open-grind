<script lang="ts">
	import type { RenderedGridProfile } from "#lib/grid/grid.ts";
	import Distance from "./Distance.svelte";
	import OnlineStatus from "./OnlineStatus.svelte";
	import ProfileSummary from "./ProfileSummary.svelte";
	import RightNowBadge from "./RightNowBadge.svelte";

	let {
		row,
		ourProfile,
		featured = false,
		reserveActions = false,
	}: {
		row: RenderedGridProfile;
		ourProfile: boolean;
		featured?: boolean;
		reserveActions?: boolean;
	} = $props();
</script>

<div class="flex flex-col p-4">
	<ProfileSummary
		headline={{ displayName: row.displayName, age: row.age }}
		{featured}
		{reserveActions}
		statusSlot="profile-preview-status"
	>
		{#snippet status()}
			<OnlineStatus
				onlineUntil={row.onlineUntil}
				seen={row.seen}
				self={ourProfile}
				isVisiting={row.isVisiting}
			/>
			<Distance distance={row.distance} />
			<RightNowBadge status={row.rightNow} />
		{/snippet}
	</ProfileSummary>
</div>
