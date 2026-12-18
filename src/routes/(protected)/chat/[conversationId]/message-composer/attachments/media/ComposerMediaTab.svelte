<script lang="ts">
	import { onDestroy } from "svelte";
	import { toast } from "svelte-sonner";
	import type { Snippet } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
	} from "#lib/api/account-caches.ts";
	import {
		addMediaToDrawer,
		chatMediaFailureMessage,
	} from "#lib/api/messaging/chat-media.ts";
	import {
		deleteDrawerMedia,
		type DrawerMedia,
		getDrawerMedia,
	} from "#lib/api/messaging/drawer.ts";
	import MediaSheetGrid from "#lib/components/media-sheet/MediaSheetGrid.svelte";
	import { t } from "#lib/i18n/index.ts";
	import {
		discardStagedMedia,
		mediaFileKindOf,
	} from "#lib/platform/media-file.ts";
	import { pickMultipleMedia } from "#lib/platform/media-picker.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { proxyMediaUrl } from "#lib/util/media.ts";
	import { SelectionSet } from "#lib/util/selection.svelte.ts";
	import { getConversationState } from "../../../conversation-state.svelte";
	import { getMessageComposerContext } from "../../message-composer-context.svelte";
	import type { TabSelection } from "../tabs";
	import { mediaMessageDraft } from "./media-messages";
	import SentOverlay from "./SentOverlay.svelte";

	let {
		onClose,
		onSelectionChange,
		expiring,
		quickActions,
		drawerOpen = true,
	}: {
		onClose: () => void;
		onSelectionChange: (selection: TabSelection) => void;
		expiring: boolean;
		quickActions?: Snippet<[() => void]>;
		drawerOpen?: boolean;
	} = $props();

	const composer = getMessageComposerContext();
	const conversationState = $derived(getConversationState()());
	const selected = new SelectionSet<number>(10);

	let media = $state<DrawerMedia[] | null>(null);
	let error = $state<unknown>(null);
	let uploadingCount = $state(0);
	let picking = false;
	let mounted = true;
	const account = accountEpoch();
	const active = () => mounted && isAccountEpochCurrent(account);
	const owns = (conversationId: string) =>
		active() && conversationState.conversationId === conversationId;
	onDestroy(() => {
		mounted = false;
	});

	async function load() {
		const target = conversationState.conversationId;
		if (!owns(target)) return;
		media = null;
		error = null;
		try {
			const loaded = await getDrawerMedia(target);
			if (owns(target)) media = loaded;
		} catch (err) {
			if (!owns(target)) return;
			console.error(err);
			error = err;
		}
	}

	void load();

	async function addMedia() {
		const target = conversationState.conversationId;
		const allowed = () => drawerOpen && owns(target);
		if (picking || !allowed()) return;
		picking = true;
		let picked;
		try {
			picked = await pickMultipleMedia("media");
		} catch (err) {
			if (!allowed()) return;
			console.error(err);
			toast.error(
				t("chat.composer.attachments.media.errors.openPickerFailed"),
			);
			return;
		} finally {
			picking = false;
		}
		if (picked.length === 0) return;
		if (!allowed()) {
			void discardStagedMedia(picked);
			return;
		}

		uploadingCount += picked.length;
		for (const [index, item] of picked.entries()) {
			if (!allowed()) {
				const remaining = picked.slice(index);
				uploadingCount -= remaining.length;
				void discardStagedMedia(remaining);
				return;
			}
			try {
				const added = await addMediaToDrawer(item, allowed);
				if (!allowed()) continue;
				media = [
					added,
					...(media ?? []).filter(({ id }) => id !== added.id),
				];
			} catch (err) {
				if (allowed()) {
					console.error(err);
					toast.error(chatMediaFailureMessage(err));
				}
				void discardStagedMedia([item]);
			} finally {
				uploadingCount--;
			}
		}
	}

	function toggleSelected(id: number) {
		selected.toggle(id);
		onSelectionChange({ count: selected.size, action: "send" });
	}

	function describe(item: DrawerMedia) {
		const video = mediaFileKindOf(item.contentType) === "video";
		return {
			key: item.id,
			src: proxyMediaUrl(item.url, { as: video ? "video" : "image" }),
			video,
		};
	}

	export function submitSelection() {
		if (!active() || !drawerOpen || media === null) return;
		const items = media.filter((item) => selected.has(item.id));
		if (items.length === 0) return;
		const sendAsExpiring = expiring;
		selected.clear();
		onClose();
		for (const item of items) item.used = true;
		void composer().sendMessages(
			items.map((item) =>
				mediaMessageDraft({ item, expiring: sendAsExpiring }),
			),
		);
	}
</script>

{@render quickActions?.(() => void addMedia())}
<MediaSheetGrid
	showAddTile={!quickActions}
	items={media}
	{error}
	onRetry={() => void load()}
	{describe}
	{selected}
	onToggle={toggleSelected}
	emptyTitle={t("chat.composer.attachments.media.empty.title")}
	addLabel={t(
		currentPlatform() === "ios"
			? "chat.composer.attachments.media.photoLibrary"
			: "common.media.uploadPhotosOrVideos",
	)}
	onAdd={addMedia}
	pending={uploadingCount}
	remove={(item) => deleteDrawerMedia(item.id)}
	onRemoved={(item) => {
		media = (media ?? []).filter(({ id }) => id !== item.id);
	}}
>
	{#snippet overlay(item)}
		{#if item.used}
			<SentOverlay />
		{/if}
	{/snippet}
</MediaSheetGrid>
