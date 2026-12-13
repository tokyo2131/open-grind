<script lang="ts">
	import type { Snippet } from "svelte";

	import { Label } from "#lib/components/ui/label/index.ts";
	import { setFieldA11y } from "./field-a11y.svelte.ts";

	let {
		label,
		translateLabel = true,
		error,
		hint,
		control,
		picker,
	}: {
		label: string;
		translateLabel?: boolean;
		error?: string;
		hint?: string;
	} & (
		| { control: Snippet<[{ id: string }]>; picker?: never }
		| { picker: Snippet<[{ labelId: string }]>; control?: never }
	) = $props();

	const id = $props.id();
	const descriptionId = `${id}-description`;
	const invalid = $derived(Boolean(error));
	const describedBy = $derived(error || hint ? descriptionId : undefined);

	setFieldA11y({
		get invalid() {
			return invalid;
		},
		get describedBy() {
			return describedBy;
		},
	});
</script>

<div class="flex flex-col gap-1.5">
	<Label
		class="px-1"
		for={control ? id : undefined}
		id={picker ? id : undefined}
		translate={translateLabel ? undefined : "no"}
	>
		{label}
	</Label>
	{@render control?.({ id })}
	{@render picker?.({ labelId: id })}
	{#if error}
		<p
			id={descriptionId}
			role="alert"
			class="px-1 text-xs text-destructive"
		>
			{error}
		</p>
	{:else if hint}
		<p id={descriptionId} class="px-1 text-xs text-muted-foreground">
			{hint}
		</p>
	{/if}
</div>
