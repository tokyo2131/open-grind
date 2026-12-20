<script lang="ts">
	import { onMount, untrack } from "svelte";
	import { toast } from "svelte-sonner";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import { httpStatusOf } from "#lib/api/api-error.ts";
	import {
		deleteProfilePhotos,
		getProfileUploadedPhotos,
		uploadProfilePhoto,
	} from "#lib/api/users/profiles.ts";
	import PreviousUploadsSheet from "#lib/components/media-sheet/PreviousUploadsSheet.svelte";
	import MediaSlotGrid from "#lib/components/shared/MediaSlotGrid.svelte";
	import { formatInteger } from "#lib/i18n/format.ts";
	import { t } from "#lib/i18n/index.ts";
	import { PROFILE_PHOTO_AWAITING_REVIEW } from "#lib/model/users/profiles.ts";
	import { discardStagedMedia } from "#lib/platform/media-file.ts";
	import {
		receiveMedia,
		screenMedia,
	} from "#lib/platform/media-intake.svelte.ts";
	import { Generation } from "#lib/util/generation.ts";
	import { profileMediaUrl } from "#lib/util/media.ts";
	import { moveItem } from "#lib/util/reorder.ts";
	import type { PickedMedia } from "#lib/platform/media-picker.ts";
	import { maxProfilePhotos } from "./options";
	import { pickProfilePhotos } from "./pick-profile-photos";

	type PreviousUpload = { mediaHash: string; state: number };

	let {
		medias = $bindable(),
		removed = $bindable([]),
		ourProfileId,
		disabled = false,
	}: {
		medias: { mediaHash: string; pending?: boolean }[];
		removed?: string[];
		ourProfileId: number;
		disabled?: boolean;
	} = $props();

	let uploading = $state<string[]>([]);
	let adding = $state(false);
	let sheetOpen = $state(false);
	let takenOnGrindr = $state(false);
	const operations = new Generation();
	let owner = untrack(() => ourProfileId);
	let available = $state(true);
	let mounted = true;

	function resetWork() {
		operations.next();
		uploading = [];
		adding = false;
		sheetOpen = false;
	}

	$effect(() => {
		const profileId = ourProfileId;
		if (profileId === owner) return;
		owner = profileId;
		available = true;
		resetWork();
	});

	onMount(() => {
		const release = registerAccountCache({
			reset: () => {
				available = false;
				resetWork();
			},
		});
		return () => {
			mounted = false;
			operations.next();
			release();
		};
	});

	const room = $derived(maxProfilePhotos - medias.length - uploading.length);
	const canAdd = $derived(
		available && room > 0 && (!__DEMO__ || __SCREENSHOTS__),
	);
	const canEdit = () =>
		mounted && available && ourProfileId === owner && !disabled;

	function slotKey(mediaHash: string, index: number): string {
		return `${mediaHash}${index}`;
	}

	const removedKeys = $derived(
		new Set(
			medias.flatMap(({ mediaHash }, index) =>
				removed.includes(mediaHash) ? [slotKey(mediaHash, index)] : [],
			),
		),
	);

	function toggleRemoved(mediaHash: string) {
		if (!canEdit()) return;
		removed = removed.includes(mediaHash)
			? removed.filter((hash) => hash !== mediaHash)
			: [...removed, mediaHash];
	}

	const slots = $derived([
		...medias.map((media, index) => {
			const slot = formatInteger(index + 1);
			return {
				key: slotKey(media.mediaHash, index),
				src: profileMediaUrl({
					mediaHash: media.mediaHash,
					size: "thumb",
				}),
				alt: t(
					media.pending
						? "settings.profile.photos.a11y.slotAwaitingReview"
						: "settings.profile.photos.a11y.slot",
					{ slot },
				),
				deleteLabel: t("settings.profile.photos.a11y.removeSlot", {
					slot,
				}),
				undoLabel: t("settings.profile.photos.a11y.keepSlot", { slot }),
				onDelete: () => toggleRemoved(media.mediaHash),
			};
		}),
		...uploading.map((key) => ({
			key: `uploading:${key}`,
			src: null,
			alt: t("settings.profile.photos.a11y.uploading"),
			pending: true,
		})),
	]);

	async function loadPreviousUploads(): Promise<PreviousUpload[]> {
		const { medias: uploaded } = await getProfileUploadedPhotos({
			selected: false,
		});
		const shown = new Set(medias.map(({ mediaHash }) => mediaHash));
		return uploaded.filter(({ mediaHash }) => !shown.has(mediaHash));
	}

	function addFromUploads(chosen: PreviousUpload[]): boolean {
		if (!canEdit()) return false;
		medias = [
			...medias,
			...chosen.map(({ mediaHash, state }) => ({
				mediaHash,
				pending: state === PROFILE_PHOTO_AWAITING_REVIEW,
			})),
		];
		return true;
	}

	async function add(received?: PickedMedia[]) {
		if (!canEdit() || adding) {
			if (received) void discardStagedMedia(received);
			return;
		}
		const operation = operations.next();
		const profileId = ourProfileId;
		const epoch = accountEpoch();
		const isCurrent = () =>
			mounted &&
			available &&
			ourProfileId === profileId &&
			isAccountEpochCurrent(epoch) &&
			!operations.isStale(operation);
		adding = true;
		try {
			const photos =
				received === undefined
					? await pickProfilePhotos(isCurrent)
					: (
							await screenMedia({
								media: received,
								videos: false,
								isCurrent,
							})
						).map(({ media }) => media);
			if (!isCurrent() || disabled) {
				if (photos.length > 0) void discardStagedMedia(photos);
				return;
			}
			await upload(photos, isCurrent);
		} finally {
			if (isCurrent()) adding = false;
		}
	}

	receiveMedia(() =>
		canAdd && !disabled && !adding
			? {
					label: t("settings.profile.photos.dropToAdd"),
					videos: false,
					receive: (media) => void add(media),
				}
			: null,
	);

	async function upload(picked: PickedMedia[], isCurrent: () => boolean) {
		const accepted = picked.slice(0, Math.max(0, room));
		if (picked.length > accepted.length) {
			toast.error(
				t("settings.profile.photos.errors.leftOut.title", {
					count: picked.length - accepted.length,
				}),
				{
					description: t(
						"settings.profile.photos.errors.leftOut.description",
						{ count: maxProfilePhotos },
					),
				},
			);
			void discardStagedMedia(picked.slice(accepted.length));
		}
		uploading = [...uploading, ...accepted.map(({ key }) => key)];
		for (const [index, media] of accepted.entries()) {
			if (!isCurrent()) {
				void discardStagedMedia(accepted.slice(index));
				return;
			}
			try {
				const uploaded = await uploadProfilePhoto(media, takenOnGrindr);
				if (isCurrent()) medias = [...medias, uploaded];
			} catch (error) {
				if (!isCurrent()) continue;
				console.error(error);
				const dailyLimit = httpStatusOf(error) === 403;
				toast.error(
					t(
						dailyLimit
							? "settings.profile.photos.errors.dailyLimit"
							: "settings.profile.photos.errors.uploadFailed",
					),
				);
				if (dailyLimit) {
					const dropped = new Set(
						accepted.slice(index).map(({ key }) => key),
					);
					uploading = uploading.filter((key) => !dropped.has(key));
					void discardStagedMedia(accepted.slice(index + 1));
					return;
				}
			} finally {
				if (isCurrent())
					uploading = uploading.filter((key) => key !== media.key);
			}
		}
	}
</script>

<label class="mb-2 flex items-center gap-2 text-sm">
	<input type="checkbox" bind:checked={takenOnGrindr} {disabled} />
	{t("settings.profile.photos.takenOnGrindr")}
</label>

<MediaSlotGrid
	{slots}
	removed={removedKeys}
	minSlots={canAdd ? maxProfilePhotos - 1 : maxProfilePhotos}
	disabled={!available || disabled || uploading.length > 0}
	add={canAdd
		? {
				label: t("settings.profile.photos.add"),
				disabled: disabled || adding,
				onclick: () => (sheetOpen = true),
			}
		: undefined}
	onReorder={({ from, to }) => {
		if (canEdit()) medias = moveItem({ items: medias, from, to });
	}}
/>

<PreviousUploadsSheet
	bind:open={sheetOpen}
	uploadLabel={t("settings.profile.photos.upload")}
	submitLabel={t("settings.profile.photos.submit")}
	max={room}
	load={loadPreviousUploads}
	describe={({ mediaHash }) => ({
		key: mediaHash,
		src: profileMediaUrl({ mediaHash, size: "thumb" }),
		video: false,
	})}
	onUpload={() => void add()}
	onDelete={async ({ mediaHash }) => {
		if (!canEdit()) return;
		await deleteProfilePhotos({
			cacheProfileId: ourProfileId,
			mediaHashes: [mediaHash],
		});
	}}
	onSubmit={addFromUploads}
/>
