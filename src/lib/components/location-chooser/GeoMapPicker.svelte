<script lang="ts">
	import { Spinner } from "#lib/components/ui/spinner/index.ts";
	import type { Coordinates } from "#lib/location/location-request.svelte.ts";

	let {
		pinPos = $bindable(),
		locked = false,
		initialView,
		describedBy,
		goTo,
	}: {
		pinPos?: Coordinates;
		locked?: boolean;
		initialView?: Coordinates & { zoom: number };
		describedBy?: string;
		goTo?: Coordinates & { zoom: number };
	} = $props();
</script>

{#await import("./GeoMap.svelte")}
	<div class="flex h-full items-center justify-center">
		<Spinner class="size-8" />
	</div>
{:then { default: GeoMap }}
	<GeoMap bind:pinPos {initialView} {locked} {describedBy} {goTo} />
{/await}
