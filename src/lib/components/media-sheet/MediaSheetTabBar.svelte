<script lang="ts">
	import type { Snippet } from "svelte";
	import type { Attachment } from "svelte/attachments";

	import ProgressiveBlur from "#lib/components/shared/ProgressiveBlur.svelte";
	import * as Tabs from "#lib/components/ui/tabs/index.ts";

	let { children, trailing }: { children: Snippet; trailing?: Snippet } =
		$props();

	const reserveFooterHeight: Attachment<HTMLElement> = (node) => {
		const owner = node.parentElement;
		if (!owner) return;
		const publish = () => {
			owner.style.setProperty(
				"--media-sheet-footer-height",
				`${node.offsetHeight}px`,
			);
		};
		publish();
		if (typeof ResizeObserver === "undefined")
			return () =>
				owner.style.removeProperty("--media-sheet-footer-height");
		const observer = new ResizeObserver(publish);
		observer.observe(node);
		return () => {
			observer.disconnect();
			owner.style.removeProperty("--media-sheet-footer-height");
		};
	};
</script>

<div
	data-slot="media-sheet-tab-bar"
	class="absolute inset-x-0 bottom-0 z-10 select-none"
	{@attach reserveFooterHeight}
>
	<ProgressiveBlur
		direction="bottomToTop"
		class="relative"
		bgClass="bg-linear-to-t from-background to-transparent"
		contentClass={trailing
			? "grid grid-cols-[1fr_auto_1fr] items-end gap-x-2 px-3 pt-1 pb-2 in-data-[text-scale-tier=accessibility]:grid-cols-1"
			: "flex justify-center px-3 pt-1 pb-2"}
	>
		<Tabs.List
			class={[
				"max-w-full min-w-0",
				{
					"col-start-2 in-data-[text-scale-tier=accessibility]:col-start-1 in-data-[text-scale-tier=accessibility]:justify-self-center":
						trailing,
				},
			]}
			data-autofocus
		>
			{@render children()}
		</Tabs.List>
		{#if trailing}
			<div
				class="col-start-3 max-w-full min-w-0 justify-self-end pb-1 in-data-[text-scale-tier=accessibility]:col-start-1"
			>
				{@render trailing()}
			</div>
		{/if}
	</ProgressiveBlur>
</div>
