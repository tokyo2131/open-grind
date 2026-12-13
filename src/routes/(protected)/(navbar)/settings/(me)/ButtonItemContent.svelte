<script lang="ts">
	import { Button } from "#lib/components/ui/button/index.ts";

	let {
		children,
		variant = "outline",
		...props
	}: import("svelte").ComponentProps<typeof Button> = $props();
</script>

<Button
	{variant}
	{...props}
	class={[
		"h-auto min-h-11 cursor-pointer truncate rounded-xl",
		props.class,
		"justify-start dark:hover:bg-muted",
		{ "border-white/10 dark:hover:border-white/20": variant === "outline" },
	]}
>
	{@render children?.()}
</Button>
