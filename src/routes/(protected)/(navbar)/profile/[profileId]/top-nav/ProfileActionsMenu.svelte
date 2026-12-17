<script lang="ts">
	import EyeSlashIcon from "phosphor-svelte/lib/EyeSlashIcon";
	import FlagIcon from "phosphor-svelte/lib/FlagIcon";
	import ProhibitIcon from "phosphor-svelte/lib/ProhibitIcon";

	import { blockUser } from "#lib/api/browse/blocks.ts";
	import { hideUser } from "#lib/api/browse/hides.ts";
	import { showBlockFailure } from "#lib/components/report/block-failure.ts";
	import ReportSheet from "#lib/components/report/ReportSheet.svelte";
	import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import {
		applyViewabilityChange,
		type PendingViewabilityChange,
	} from "../profile-state.svelte";
	import ProfileMenu from "./ProfileMenu.svelte";

	let {
		profileId,
		changingViewability,
		markBlocked,
		markHidden,
	}: {
		profileId: number;
		changingViewability: boolean;
		markBlocked: () => PendingViewabilityChange;
		markHidden: () => PendingViewabilityChange;
	} = $props();

	let reportOpen = $state(false);
	let menuRoot = $state<HTMLElement | null>(null);

	// The report opens from a menu item that is gone by the time the sheet
	// closes, so the sheet's own focus return lands on body. Send focus back
	// to the menu button that started the report instead (register §20).
	function returnFocusToMenu(event: Event) {
		const trigger = menuRoot?.querySelector("button");
		if (!trigger?.isConnected || trigger.closest("[inert]")) return;
		event.preventDefault();
		trigger.focus({ preventScroll: true });
	}

	function block() {
		void applyViewabilityChange({
			change: markBlocked,
			request: () => blockUser({ profileId }),
			showFailure: showBlockFailure,
		});
	}
</script>

<span class="contents" bind:this={menuRoot}>
	<ProfileMenu {profileId} disabled={changingViewability}>
		<DropdownMenu.Item onSelect={() => (reportOpen = true)}>
			<FlagIcon class="size-5" />
			{t("profile.topNav.actionsMenu.report")}
		</DropdownMenu.Item>
		<DropdownMenu.Item
			onSelect={() =>
				applyViewabilityChange({
					change: markHidden,
					request: () => hideUser({ profileId }),
					failureLabel: t("common.viewability.errors.hideFailed"),
				})}
		>
			<EyeSlashIcon class="size-5" />
			{t("profile.topNav.actionsMenu.hide")}
		</DropdownMenu.Item>
		<DropdownMenu.Item onSelect={block}>
			<ProhibitIcon class="size-5" />
			{t("profile.topNav.actionsMenu.block")}
		</DropdownMenu.Item>
	</ProfileMenu>
</span>

<ReportSheet
	bind:open={reportOpen}
	target={{ kind: "profile", profileId }}
	onBlock={block}
	onCloseAutoFocus={returnFocusToMenu}
/>
