<script lang="ts">
	import CaretRightIcon from "phosphor-svelte/lib/CaretRightIcon";

	import SettingsGlyph from "#lib/components/shared/SettingsGlyph.svelte";
	import * as Item from "#lib/components/ui/item/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { getListedLanguage } from "#lib/i18n/listed-languages.ts";
	import { looksLikeIos } from "#lib/platform/os.ts";

	let attributes: import("svelte/elements").HTMLAttributes<HTMLElement> =
		$props();

	const current = $derived(getListedLanguage());
	const ios = $derived(looksLikeIos());
</script>

{#snippet languageName(className?: string)}
	<span
		class={className}
		data-slot="language-setting-current"
		lang={current.catalog}
		dir="auto"
		translate="no"
	>
		{current.own}
	</span>
{/snippet}

<Item.Root
	variant="outline"
	class="flex-nowrap"
	data-settings-navigation-row
	{...attributes}
>
	{#snippet child({ props })}
		<a href="/settings/app/language" {...props}>
			{#if ios}
				<Item.Media
					class="size-9 rounded-lg bg-secondary text-secondary-foreground"
				>
					<SettingsGlyph kind="language" />
				</Item.Media>
			{/if}
			<Item.Content class={["min-w-0", { "flex-initial": !ios }]}>
				<Item.Title class="inline-block max-w-full min-w-0 truncate">
					{t("settings.subpage.titles.language")}
				</Item.Title>
				{#if ios}
					<Item.Description>
						{@render languageName()}
					</Item.Description>
				{/if}
			</Item.Content>
			<Item.Actions
				class={["min-w-0", { "flex-auto justify-end": !ios }]}
			>
				{#if !ios}
					{@render languageName(
						"min-w-0 truncate text-muted-foreground",
					)}
				{/if}
				<CaretRightIcon class="size-4 shrink-0" />
			</Item.Actions>
		</a>
	{/snippet}
</Item.Root>
