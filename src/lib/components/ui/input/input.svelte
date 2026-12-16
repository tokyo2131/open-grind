<script lang="ts">
	import type {
		HTMLInputAttributes,
		HTMLInputTypeAttribute,
	} from "svelte/elements";

	import {
		describedByIds,
		getFieldA11y,
	} from "#lib/components/fields/field-a11y.svelte.ts";
	import { cn, type WithElementRef } from "#lib/util/utils.ts";

	type InputType = Exclude<HTMLInputTypeAttribute, "file">;

	type Props = WithElementRef<
		Omit<HTMLInputAttributes, "type"> &
			(
				| { type: "file"; files?: FileList }
				| { type?: InputType; files?: undefined }
			)
	>;

	let {
		ref = $bindable(null),
		value = $bindable(),
		type,
		files = $bindable(),
		class: className,
		"data-slot": dataSlot = "input",
		"aria-invalid": ariaInvalid,
		"aria-describedby": ariaDescribedBy,
		...restProps
	}: Props = $props();

	const field = getFieldA11y();
	const invalid = $derived(
		ariaInvalid ?? (field?.invalid ? true : undefined),
	);
	const describedBy = $derived(
		describedByIds(ariaDescribedBy, field?.describedBy),
	);
</script>

{#if type === "file"}
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={cn(
			"h-[max(--spacing(9),1lh+--spacing(2))] w-full min-w-0 rounded-[18px] border border-transparent bg-input/50 px-3 py-1 text-base transition-[color,box-shadow,background-color] not-can-hover:min-h-11 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground not-can-hover:focus-visible:border-ring not-can-hover:focus-visible:ring-3 not-can-hover:focus-visible:ring-ring/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 md:can-hover:text-sm",
			className,
		)}
		type="file"
		bind:files
		bind:value
		{...restProps}
		aria-invalid={invalid}
		aria-describedby={describedBy}
	/>
{:else}
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={cn(
			"h-[max(--spacing(9),1lh+--spacing(2))] w-full min-w-0 rounded-[18px] border border-transparent bg-input/50 px-3 py-1 text-base transition-[color,box-shadow,background-color] not-can-hover:min-h-11 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground not-can-hover:focus-visible:border-ring not-can-hover:focus-visible:ring-3 not-can-hover:focus-visible:ring-ring/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 md:can-hover:text-sm",
			className,
		)}
		{type}
		bind:value
		{...restProps}
		aria-invalid={invalid}
		aria-describedby={describedBy}
	/>
{/if}
