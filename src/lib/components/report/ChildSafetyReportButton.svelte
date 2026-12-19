<script lang="ts">
	import CaretRightIcon from "phosphor-svelte/lib/CaretRightIcon";
	import ShieldWarningIcon from "phosphor-svelte/lib/ShieldWarningIcon";
	import type { HTMLAttributes } from "svelte/elements";

	import * as Item from "#lib/components/ui/item/index.ts";
	import { t } from "#lib/i18n/index.ts";

	let {
		onclick,
		...attributes
	}: { onclick: () => void } & HTMLAttributes<HTMLElement> = $props();
</script>

<Item.Root variant="outline" data-child-safety-report {...attributes}>
	{#snippet child({ props })}
		<button type="button" {...props} {onclick}>
			<Item.Media>
				<ShieldWarningIcon
					aria-hidden="true"
					class="size-5 text-destructive"
				/>
			</Item.Media>
			<Item.Content class="min-w-0">
				<Item.Title class="line-clamp-none text-start whitespace-normal"
					>{t("profile.report.childSafety.button")}</Item.Title
				>
			</Item.Content>
			<Item.Actions>
				<CaretRightIcon aria-hidden="true" class="size-4" />
			</Item.Actions>
		</button>
	{/snippet}
</Item.Root>
