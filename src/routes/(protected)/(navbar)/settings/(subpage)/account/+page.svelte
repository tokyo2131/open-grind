<script lang="ts">
	import { page } from "$app/state";
	import CaretRightIcon from "phosphor-svelte/lib/CaretRightIcon";
	import type { ClassValue } from "clsx";

	import { showErrorToast } from "#lib/api/error-toast.ts";
	import { deleteAccount } from "#lib/api/settings/account.ts";
	import { signOut } from "#lib/api/sign-out.ts";
	import SettingsGlyph from "#lib/components/shared/SettingsGlyph.svelte";
	import * as AlertDialog from "#lib/components/ui/alert-dialog/index.ts";
	import * as Item from "#lib/components/ui/item/index.ts";
	import { Spinner } from "#lib/components/ui/spinner/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { dismissOnBackGesture } from "#lib/platform/back-gesture-event.svelte.ts";
	import { looksLikeIos } from "#lib/platform/os.ts";
	import { RovingFocusState } from "#lib/util/roving-focus-state.svelte.ts";
	import { cn } from "#lib/util/utils.ts";

	const ROW_KEYS = [
		"privacy",
		"email",
		"password",
		"blocked",
		"hidden",
		"deleteAccount",
	];

	const rows = new RovingFocusState({
		keys: () => ROW_KEYS,
		orientation: "both",
		openerScope: page.url.pathname,
	});

	let confirming = $state(false);
	let deleting = $state(false);
	const escapeKeydownBehavior = $derived(deleting ? "ignore" : "close");

	dismissOnBackGesture({
		active: () => confirming,
		dismiss: () => {
			if (!deleting) confirming = false;
		},
	});

	async function confirmDelete() {
		if (deleting) return;
		deleting = true;
		let deleted = false;
		try {
			await deleteAccount();
			deleted = true;
			await signOut();
		} catch (error) {
			showErrorToast(
				deleted
					? { error }
					: {
							label: t("settings.account.delete.errors.failed"),
							error,
						},
			);
		} finally {
			deleting = false;
			confirming = false;
		}
	}
</script>

{#snippet rowContent(title: string, key: string)}
	<Item.Media
		class={[
			"size-9 rounded-lg bg-secondary",
			{
				"text-destructive": key === "deleteAccount",
				"text-secondary-foreground": key !== "deleteAccount",
			},
		]}
	>
		<SettingsGlyph kind={key} />
	</Item.Media>
	<Item.Content class="max-cramped:min-w-0">
		<Item.Title class="inline-block max-w-full min-w-0 truncate">
			{title}
		</Item.Title>
	</Item.Content>
	<Item.Actions class="min-w-0">
		<CaretRightIcon class="size-4 shrink-0" />
	</Item.Actions>
{/snippet}
{#snippet linkItem({
	key,
	title,
	href,
}: {
	key: string;
	title: string;
	href: string;
})}
	<Item.Root variant="outline" data-settings-navigation-row>
		{#snippet child({ props })}
			<a {href} {...props} {@attach rows.item(key)}>
				{@render rowContent(title, key)}
			</a>
		{/snippet}
	</Item.Root>
{/snippet}
<div
	class="contents"
	data-ios-list={looksLikeIos() || undefined}
	{@attach rows.container}
>
	{@render linkItem({
		key: "privacy",
		title: t("settings.subpage.titles.privacy"),
		href: "/settings/account/privacy",
	})}
	{@render linkItem({
		key: "email",
		title: t("settings.account.email"),
		href: "/settings/account/email",
	})}
	{@render linkItem({
		key: "password",
		title: t("settings.account.password"),
		href: "/settings/account/password",
	})}
	{@render linkItem({
		key: "blocked",
		title: t("settings.subpage.titles.blocked"),
		href: "/settings/account/blocked",
	})}
	{@render linkItem({
		key: "hidden",
		title: t("settings.subpage.titles.hidden"),
		href: "/settings/account/hidden",
	})}
	<Item.Root variant="outline" data-settings-navigation-row>
		{#snippet child({ props })}
			<button
				type="button"
				{...props}
				class={cn(
					props.class as ClassValue,
					"cursor-pointer text-destructive hover:bg-muted",
				)}
				onclick={() => (confirming = true)}
				{@attach rows.item("deleteAccount")}
			>
				{@render rowContent(
					t("settings.account.deleteAccount"),
					"deleteAccount",
				)}
			</button>
		{/snippet}
	</Item.Root>
</div>
<AlertDialog.Root bind:open={confirming}>
	<AlertDialog.Content {escapeKeydownBehavior}>
		<AlertDialog.Header>
			<AlertDialog.Title>
				{t("settings.account.delete.title")}
			</AlertDialog.Title>
			<AlertDialog.Description>
				{t("settings.account.delete.description")}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<fieldset disabled={deleting} class="contents">
				<AlertDialog.Cancel
					size="lg"
					data-autofocus
					disabled={deleting}
				>
					{t("common.actions.cancel")}
				</AlertDialog.Cancel>
				<AlertDialog.Action
					variant="destructive"
					size="lg"
					aria-busy={deleting}
					disabled={deleting}
					onclick={() => void confirmDelete()}
				>
					{#if deleting}
						<Spinner aria-hidden="true" />
					{/if}
					{t("settings.account.delete.confirm")}
				</AlertDialog.Action>
			</fieldset>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
