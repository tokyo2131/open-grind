<script lang="ts">
	import { PIN_ZOOM } from "#lib/components/location-chooser/constants.ts";
	import GeoMapPicker from "#lib/components/location-chooser/GeoMapPicker.svelte";
	import { Label } from "#lib/components/ui/label/index.ts";
	import { Switch } from "#lib/components/ui/switch/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { draftFromMessage } from "#lib/model/messaging/messages.ts";
	import type { Coordinates } from "#lib/location/location-request.svelte.ts";
	import { getMessageComposerContext } from "../../message-composer-context.svelte";
	import type { TabSelection } from "../tabs";
	import { approximateCoordinates } from "./approximate-location";

	let {
		onClose,
		onSelectionChange,
		pinPos = $bindable(),
		hintId,
	}: {
		pinPos?: Coordinates;
		hintId?: string;
		onClose: () => void;
		onSelectionChange: (selection: TabSelection) => void;
	} = $props();

	const composer = getMessageComposerContext();
	const approximateId = $props.id();
	const precisionId = `${approximateId}-precision`;

	// Exact GPS stays available. Approximate is opt-in and uses the same
	// ~110 m cell as coarsenGeohash.
	let approximate = $state(false);

	const count = $derived(pinPos ? 1 : 0);
	const precisionKey = $derived(
		approximate
			? "chat.composer.attachments.location.precision.approximate"
			: "chat.composer.attachments.location.precision.exact",
	);
	$effect(() => {
		onSelectionChange({ count, action: "sendLocation" });
	});

	function pointToSend(point: Coordinates): Coordinates {
		return approximate ? approximateCoordinates(point) : point;
	}

	export function submitSelection() {
		if (!pinPos || composer().disabled) return;
		const { lat, lon } = pointToSend(pinPos);
		onClose();
		void composer().sendMessages([
			draftFromMessage({ type: "Location", body: { lat, lon } }),
		]);
	}
</script>

<p id={hintId} class="sr-only">
	{t("chat.composer.attachments.location.a11y.description")}
</p>
<div
	class="relative mx-auto mb-[calc(var(--sheet-actions-clearance)-var(--sheet-panel-padding-bottom))] aspect-square w-[min(100%,max(12rem,50svh))] overflow-hidden rounded-lg"
	data-vaul-no-drag
>
	<GeoMapPicker
		bind:pinPos
		initialView={pinPos ? { ...pinPos, zoom: PIN_ZOOM } : undefined}
		describedBy={hintId}
	/>
	<div class="pointer-events-none absolute inset-x-2 top-2 z-20">
		<div
			data-slot="location-precision"
			class="pointer-events-auto flex max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-popover/95 px-2 py-1 text-xs text-popover-foreground shadow-sm ring-1 ring-border"
		>
			<Label for={approximateId} class="gap-2 text-xs">
				<Switch
					id={approximateId}
					size="sm"
					bind:checked={approximate}
					aria-describedby={precisionId}
				/>
				{t("chat.composer.attachments.location.approximate")}
			</Label>
			<span
				id={precisionId}
				class="text-muted-foreground"
				aria-live="polite"
			>
				{t(precisionKey)}
			</span>
		</div>
	</div>
</div>
