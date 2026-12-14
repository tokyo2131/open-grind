<script lang="ts">
	import LockSimpleIcon from "phosphor-svelte/lib/LockSimpleIcon";

	import {
		accountEpoch,
		isAccountEpochCurrent,
	} from "#lib/api/account-caches.ts";
	import { getConversationMessages } from "#lib/api/messaging/messages.ts";
	import { conversationIdFor } from "#lib/chat/conversation-id.ts";
	import AlbumPreview from "#lib/components/album/AlbumPreview.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { sharedProfileAlbums } from "./shared-profile-albums";

	let {
		profileId,
		ourProfileId,
	}: { profileId: number; ourProfileId: number } = $props();
	const conversationId = $derived(
		conversationIdFor({ profileId, ourProfileId }),
	);
	let show = $state(false);
	let loading = $state(false);
	let unavailable = $state(false);
	let albums = $state<ReturnType<typeof sharedProfileAlbums>>([]);
	const region = $props.id();

	$effect(() => {
		if (!show) return;
		const id = conversationId;
		const peer = profileId;
		const epoch = accountEpoch();
		const controller = new AbortController();
		const current = () =>
			!controller.signal.aborted && isAccountEpochCurrent(epoch);
		loading = true;
		unavailable = false;
		albums = [];
		void getConversationMessages({ conversationId: id })
			.then(
				({ messages }) => {
					if (current())
						albums = sharedProfileAlbums(messages, {
							conversationId: id,
							profileId: peer,
						});
				},
				() => {
					if (current()) unavailable = true;
				},
			)
			.finally(() => {
				if (current()) loading = false;
			});
		return () => controller.abort();
	});
</script>

<section class="mt-4 border-t border-border">
	<button
		type="button"
		class="flex min-h-12 w-full items-center gap-2 text-left font-semibold focus-visible:outline-primary"
		aria-expanded={show}
		aria-controls={region}
		onclick={() => (show = !show)}
	>
		<LockSimpleIcon class="size-5 text-primary" aria-hidden="true" />
		{t("profile.sharedAlbums.label")}
	</button>
	<div id={region} hidden={!show}>
		{#if show}
			{#if loading}
				<p class="text-sm text-muted-foreground" role="status">
					{t("profile.sharedAlbums.loading")}
				</p>
			{:else if unavailable}
				<p class="text-sm text-muted-foreground" role="status">
					{t("profile.sharedAlbums.unavailable")}
				</p>
			{:else if albums.length === 0}
				<p class="text-sm text-muted-foreground" role="status">
					{t("profile.sharedAlbums.empty")}
				</p>
			{:else}
				<div class="grid grid-cols-3 gap-2">
					{#each albums as album, index (album.id)}
						<AlbumPreview
							albumId={album.id}
							coverUrl={null}
							hasPhoto={album.hasPhoto}
							hasVideo={album.hasVideo}
							freshAccess
							label={t("profile.sharedAlbums.open", {
								number: String(index + 1),
							})}
							class="aspect-square w-full rounded-lg border border-border bg-card"
						/>
					{/each}
				</div>
			{/if}
			<a
				class="inline-flex min-h-11 items-center text-sm underline"
				href="/chat/{conversationId}"
			>
				{t("profile.sharedAlbums.openChat")}
			</a>
		{/if}
	</div>
</section>
