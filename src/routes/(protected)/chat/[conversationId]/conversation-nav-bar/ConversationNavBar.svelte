<script lang="ts">
	import ArrowLeftIcon from "phosphor-svelte/lib/ArrowLeftIcon";

	import { testRelayFrom } from "#lib/calling/invitation.ts";
	import BackLink from "#lib/components/navigation/BackLink.svelte";
	import ProgressiveBlur from "#lib/components/shared/ProgressiveBlur.svelte";
	import { Skeleton } from "#lib/components/ui/skeleton/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { looksLikeIos } from "#lib/platform/os.ts";
	import { topChrome } from "#lib/util/screen-chrome.svelte.ts";
	import { getConversationState } from "../conversation-state.svelte";
	import { getMessageJump } from "../messages/jump-to-message";
	import ConversationCalls from "./ConversationCalls.svelte";
	import ConversationHistorySearch from "./ConversationHistorySearch.svelte";
	import ConversationNavBarProfile from "./ConversationNavBarProfile.svelte";
	import SavedChatDialog from "./SavedChatDialog.svelte";

	const testRelay = import.meta.env.DEV
		? import.meta.env.VITE_NIGHTGILT_TEST_CALL_RELAY
		: undefined;
	const relay = testRelayFrom(testRelay);
	let { loadEarlier }: { loadEarlier: () => Promise<boolean> } = $props();
	const conversationState = $derived(getConversationState()());
	const jump = getMessageJump();
	let searching = $state(false);
</script>

<ProgressiveBlur
	direction="topToBottom"
	class="absolute z-10 h-(--chat-header-height) w-full shrink-0"
	bgClass="bg-linear-to-b max-split:from-background split:from-card to-transparent"
	contentClass="flex items-center h-full"
	tag="nav"
	aria-label={t("chat.conversation.navBar.a11y.navigation")}
	{@attach topChrome}
>
	<BackLink
		href="/chat"
		label={t("chat.conversation.navBar.a11y.back")}
		class="-me-2 flex h-full w-19 items-center justify-center rounded-full -outline-offset-2"
	>
		<ArrowLeftIcon size={32} />
	</BackLink>
	{#if conversationState.profile !== null}
		{#if !searching}
			<ConversationNavBarProfile profile={conversationState.profile} />
			{#if looksLikeIos()}
				{#key conversationState.conversationId}
					<SavedChatDialog
						conversationId={conversationState.conversationId}
						ourProfileId={conversationState.ourProfileId}
						peerId={conversationState.profile.profileId}
						messages={conversationState.messages}
						hasEarlier={conversationState.pageKey !== null}
						loadingEarlier={conversationState.loadingMore}
						{loadEarlier}
						ready={!conversationState.loading &&
							!conversationState.error &&
							!conversationState.refreshFailed}
					/>
				{/key}
			{/if}
		{/if}
		{#key conversationState.conversationId}
			<ConversationHistorySearch
				messages={conversationState.messages}
				hasEarlier={conversationState.pageKey !== null}
				loadingEarlier={conversationState.loadingMore}
				{loadEarlier}
				{jump}
				bind:open={searching}
			/>
		{/key}
		{#if relay && !searching}
			{#key conversationState.conversationId}
				<ConversationCalls {relay} />
			{/key}
		{/if}
	{:else if conversationState.error}
		<span class="flex-1">{t("chat.conversation.errors.loadFailed")}</span>
	{:else}
		<div class="flex flex-1 items-center gap-3 py-4 ps-2">
			<Skeleton class="size-avatar rounded-full" />
			<div class="flex flex-col gap-2">
				<Skeleton class="h-4 w-20 rounded-md" />
				<Skeleton class="h-3 w-12 rounded-md" />
			</div>
		</div>
	{/if}
</ProgressiveBlur>
