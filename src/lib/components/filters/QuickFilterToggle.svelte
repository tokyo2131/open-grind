<script lang="ts">
	import { buttonVariants } from "#lib/components/ui/button/index.ts";
	import { Toggle } from "#lib/components/ui/toggle/index.ts";

	let {
		pressed = $bindable(false),
		class: className,
		...restProps
	}: import("svelte").ComponentProps<typeof Toggle> = $props();
</script>

<Toggle
	bind:pressed
	class={[
		buttonVariants({ variant: "secondary" }),
		"h-auto min-h-11 py-1 rounded-none first:rounded-l-xl last:rounded-r-xl focus:z-10 focus-visible:z-10 data-[state=on]:bg-popover-foreground data-[state=on]:text-popover data-[state=on]:hover:bg-popover-foreground/85 data-[state=on]:hover:text-popover",
		className,
	]}
	{...restProps}
/>
