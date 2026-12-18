<script lang="ts">
	import BookmarkSimpleIcon from "phosphor-svelte/lib/BookmarkSimpleIcon";
	import CaretDownIcon from "phosphor-svelte/lib/CaretDownIcon";
	import CaretUpIcon from "phosphor-svelte/lib/CaretUpIcon";
	import MapPinIcon from "phosphor-svelte/lib/MapPinIcon";
	import TrashIcon from "phosphor-svelte/lib/TrashIcon";
	import { onMount } from "svelte";

	import { registerAccountCache } from "#lib/api/account-caches.ts";
	import Button from "#lib/components/ui/button/button.svelte";
	import { Input } from "#lib/components/ui/input/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import {
		moveSavedLocation,
		removeSavedLocation,
		renameSavedLocation,
		reorderSavedLocation,
		savedLocations,
		saveLocation,
	} from "#lib/location/saved-locations-store.ts";
	import {
		SAVED_LOCATION_LIMIT,
		SAVED_LOCATION_NAME_MAX,
		type SavedLocation,
		savedLocationAt,
		savedLocationCell,
		savedLocationCenter,
		SavedLocationError,
	} from "#lib/location/saved-locations.ts";
	import { Generation } from "#lib/util/generation.ts";
	import type { Coordinates } from "#lib/model/geohash.ts";

	let {
		pinPos,
		onPick,
	}: {
		pinPos: Coordinates | undefined;
		onPick: (coordinates: Coordinates) => void;
	} = $props();

	const list = $derived(savedLocations());
	const current = $derived(savedLocationAt(list, pinPos));

	const changes = new Generation();
	let target = $state.raw<Coordinates | null>(null);
	const pinMoved = $derived(
		target !== null &&
			(!pinPos ||
				savedLocationCell(target) !== savedLocationCell(pinPos)),
	);
	let saving = $state(false);
	let editing = $state(false);
	let draftName = $state("");
	let error = $state<string | null>(null);

	function messageFor(cause: unknown): string {
		if (cause instanceof SavedLocationError) {
			return cause.reason === "full"
				? t("browse.locationChooser.saved.full", {
						limit: String(SAVED_LOCATION_LIMIT),
					})
				: t("browse.locationChooser.saved.emptyName");
		}
		console.error(cause);
		return t("browse.locationChooser.saved.saveFailed");
	}

	async function run(work: () => Promise<void>): Promise<boolean> {
		const operation = changes.next();
		error = null;
		try {
			await work();
			return !changes.isStale(operation);
		} catch (cause) {
			if (!changes.isStale(operation)) error = messageFor(cause);
			return false;
		}
	}

	function endNaming() {
		changes.next();
		target = null;
		saving = false;
		draftName = "";
		error = null;
	}

	function startNaming() {
		if (!pinPos) return;
		endNaming();
		target = { lat: pinPos.lat, lon: pinPos.lon };
		draftName = current?.name ?? "";
	}

	async function confirmSave(event: SubmitEvent) {
		event.preventDefault();
		if (!target || pinMoved || saving || !draftName.trim()) return;
		const coordinates = target;
		saving = true;
		const work = run(() => saveLocation({ name: draftName, coordinates }));
		const operation = changes.current;
		const saved = await work;
		if (changes.isStale(operation)) return;
		saving = false;
		if (saved) endNaming();
	}

	onMount(() => {
		const release = registerAccountCache({
			reset: () => {
				endNaming();
				editing = false;
			},
		});
		return () => {
			changes.next();
			release();
		};
	});

	function rename(entry: SavedLocation, name: string) {
		if (name.trim() === entry.name) return;
		void run(() => renameSavedLocation({ id: entry.id, name }));
	}
</script>

<section
	class="saved-locations flex flex-col gap-2 px-1 pt-2"
	aria-labelledby="saved-locations-title"
	data-slot="saved-locations"
>
	<div class="flex items-center justify-between gap-2">
		<h3 id="saved-locations-title" class="text-sm font-semibold">
			{t("browse.locationChooser.saved.title")}
		</h3>
		<div class="flex gap-1">
			{#if list.length > 0}
				<Button
					variant="ghost"
					size="sm"
					aria-pressed={editing}
					onclick={() => {
						editing = !editing;
						endNaming();
					}}
				>
					{editing
						? t("browse.locationChooser.saved.done")
						: t("browse.locationChooser.saved.edit")}
				</Button>
			{/if}
			{#if !editing}
				<Button
					variant="outline"
					size="sm"
					disabled={!pinPos}
					aria-expanded={target !== null}
					onclick={startNaming}
				>
					<BookmarkSimpleIcon weight={current ? "fill" : "regular"} />
					{t("browse.locationChooser.saved.savePin")}
				</Button>
			{/if}
		</div>
	</div>

	{#if target}
		<form class="flex items-center gap-2" onsubmit={confirmSave}>
			<Input
				aria-label={t("browse.locationChooser.saved.nameLabel")}
				placeholder={t("browse.locationChooser.saved.namePlaceholder")}
				maxlength={SAVED_LOCATION_NAME_MAX}
				bind:value={draftName}
				readonly={saving}
				autofocus
				class="min-w-0 flex-1"
			/>
			<Button
				type="submit"
				size="sm"
				disabled={pinMoved || saving || !draftName.trim()}
			>
				{t("browse.locationChooser.saved.confirmSave")}
			</Button>
			<Button variant="ghost" size="sm" onclick={endNaming}>
				{t("browse.locationChooser.saved.cancel")}
			</Button>
		</form>
		{#if pinMoved && !saving}
			<p class="text-xs text-muted-foreground" role="status">
				{t("browse.locationChooser.saved.pinMoved")}
			</p>
		{/if}
	{/if}

	{#if error}
		<p class="text-sm text-destructive" role="alert">{error}</p>
	{/if}

	{#if editing}
		<ul class="flex flex-col gap-1.5">
			{#each list as entry, index (entry.id)}
				<li class="flex items-center gap-1">
					<Input
						aria-label={t("browse.locationChooser.saved.rename", {
							name: entry.name,
						})}
						value={entry.name}
						maxlength={SAVED_LOCATION_NAME_MAX}
						class="h-9 min-w-0 flex-1"
						onchange={(event) =>
							rename(entry, event.currentTarget.value)}
					/>
					<Button
						variant="ghost"
						size="icon"
						disabled={!pinPos}
						aria-label={t("browse.locationChooser.saved.movePin", {
							name: entry.name,
						})}
						onclick={() => {
							const coordinates = pinPos;
							if (coordinates)
								void run(() =>
									moveSavedLocation({
										id: entry.id,
										coordinates,
									}),
								);
						}}
					>
						<MapPinIcon />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						disabled={index === 0}
						aria-label={t(
							"browse.locationChooser.saved.moveEarlier",
							{ name: entry.name },
						)}
						onclick={() =>
							void run(() =>
								reorderSavedLocation({
									id: entry.id,
									offset: -1,
								}),
							)}
					>
						<CaretUpIcon />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						disabled={index === list.length - 1}
						aria-label={t(
							"browse.locationChooser.saved.moveLater",
							{ name: entry.name },
						)}
						onclick={() =>
							void run(() =>
								reorderSavedLocation({
									id: entry.id,
									offset: 1,
								}),
							)}
					>
						<CaretDownIcon />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						class="text-destructive"
						aria-label={t("browse.locationChooser.saved.remove", {
							name: entry.name,
						})}
						onclick={() =>
							void run(() => removeSavedLocation(entry.id))}
					>
						<TrashIcon />
					</Button>
				</li>
			{/each}
		</ul>
	{:else if list.length > 0}
		<ul class="saved-location-chips flex gap-1.5 overflow-x-auto pb-1">
			{#each list as entry (entry.id)}
				<li class="shrink-0">
					<Button
						variant={current?.id === entry.id
							? "secondary"
							: "outline"}
						size="sm"
						aria-pressed={current?.id === entry.id}
						onclick={() => onPick(savedLocationCenter(entry))}
					>
						{entry.name}
					</Button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="text-xs text-muted-foreground">
			{t("browse.locationChooser.saved.hint")}
		</p>
	{/if}
</section>

<style>
	.saved-location-chips {
		scrollbar-width: none;
		-webkit-overflow-scrolling: touch;
	}
</style>
