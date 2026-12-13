<script lang="ts">
	import type { HTMLTextareaAttributes } from "svelte/elements";

	import {
		describedByIds,
		getFieldA11y,
	} from "#lib/components/fields/field-a11y.svelte.ts";
	import {
		cn,
		type WithElementRef,
		type WithoutChildren,
	} from "#lib/util/utils.ts";
	import { fieldSizingFallback } from "./field-sizing-fallback.svelte";

	let {
		ref = $bindable(null),
		value = $bindable(),
		class: className,
		"data-slot": dataSlot = "textarea",
		"aria-invalid": ariaInvalid,
		"aria-describedby": ariaDescribedBy,
		...restProps
	}: WithoutChildren<WithElementRef<HTMLTextareaAttributes>> = $props();

	const field = getFieldA11y();
	const invalid = $derived(
		ariaInvalid ?? (field?.invalid ? true : undefined),
	);
	const describedBy = $derived(
		describedByIds(ariaDescribedBy, field?.describedBy),
	);
</script>

<textarea
	bind:this={ref}
	data-slot={dataSlot}
	class={cn(
		"flex field-sizing-content min-h-16 w-full resize-none rounded-[18px] border border-transparent bg-input/50 px-3 py-3 text-base transition-[color,box-shadow,background-color] placeholder:text-muted-foreground not-can-hover:focus-visible:border-ring not-can-hover:focus-visible:ring-3 not-can-hover:focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 md:can-hover:text-sm",
		className,
	)}
	bind:value
	{...restProps}
	aria-invalid={invalid}
	aria-describedby={describedBy}
	{@attach fieldSizingFallback(() => value)}
></textarea>
