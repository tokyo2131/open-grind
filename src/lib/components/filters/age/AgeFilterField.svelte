<script lang="ts">
	import { Label } from "#lib/components/ui/label/index.ts";
	import { Switch } from "#lib/components/ui/switch/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { ageRangeLabel } from "#lib/model/browse/grid/filters.ts";
	import FilterField from "../FilterField.svelte";
	import AgeFilterSlider from "./AgeFilterSlider.svelte";

	let {
		checked = $bindable(),
		value = $bindable(),
	}: { checked: boolean; value: number[] } = $props();

	const label = $derived(ageRangeLabel(value));

	const uid = $props.id();
</script>

<div class="inline-block w-full space-y-3">
	<FilterField>
		<div class="min-w-0 flex-1">
			<Label for="filters-age-{uid}"
				>{t("common.filters.age.label")}</Label
			>
			<p class="truncate text-sm text-muted-foreground">{label}</p>
		</div>
		<Switch id="filters-age-{uid}" bind:checked />
	</FilterField>
	<div class="ps-7">
		<AgeFilterSlider
			bind:value={
				() => value,
				(v: number[]) => {
					checked = true;
					value = v;
				}
			}
		/>
	</div>
</div>
