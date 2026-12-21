<script lang="ts">
	import { invoke } from "@tauri-apps/api/core";
	import { version } from "$app/env";
	import { page } from "$app/state";

	import PageTitle from "#lib/components/shared/PageTitle.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { scrollsToTopOnStatusBarTap } from "#lib/platform/status-bar-tap.ts";
	import { RovingFocusState } from "#lib/util/roving-focus-state.svelte.ts";
	import { scrollMemory } from "#lib/util/scroll-memory.ts";
	import AccountSettingsLink from "./AccountSettingsLink.svelte";
	import AlbumsLink from "./AlbumsLink.svelte";
	import AppSettingsLink from "./AppSettingsLink.svelte";
	import ProfileLink from "./ProfileLink.svelte";
	import SettingsSearch from "./SettingsSearch.svelte";
	import SignOutButton from "./SignOutButton.svelte";
	import Socials from "./Socials.svelte";

	const ios = currentPlatform() === "ios";
	const releaseVersion = ios
		? invoke<unknown>("ios_release_version")
				.then((release) =>
					typeof release === "string" &&
					release === release.trim() &&
					/^\d+\.\d+\.\d+$/.test(release)
						? release
						: null,
				)
				.catch(() => null)
		: null;

	const { data }: import("./$types").PageProps = $props();

	let projectOpen = $state(false);
	const PROJECT_LINKS = [
		"website",
		"sourceCode",
		"announcements",
		"discussion",
	];
	const LINK_KEYS = [
		"profile",
		"albums",
		"account",
		"app",
		"signOut",
		...(ios ? ["project"] : []),
	];

	const links = new RovingFocusState({
		keys: () => [
			...LINK_KEYS,
			...(!ios || projectOpen ? PROJECT_LINKS : []),
		],
		orientation: "both",
		openerScope: page.url.pathname,
	});
</script>

<PageTitle page={t("shell.navBar.a11y.me")} />

<main class="screen-nav-host flex flex-col">
	{#if !ios}<h1 class="sr-only">{t("shell.navBar.a11y.me")}</h1>{/if}
	<div class="flex w-full shrink-0 justify-center px-3 pt-3">
		<div class="w-full max-w-120">
			<SettingsSearch />
		</div>
	</div>
	<div
		data-slot="me-scroller"
		class="min-h-0 w-full flex-1 scroll-pb-nav-clear overflow-y-auto overscroll-contain"
		{@attach scrollsToTopOnStatusBarTap}
		{@attach scrollMemory("/settings")}
	>
		<div class="flex w-full p-3 pb-nav-clear">
			<div
				class={[
					"m-auto flex w-full max-w-120 flex-col",
					{ "me-ios gap-0": ios, "gap-2": !ios },
				]}
				{@attach links.container}
			>
				{#if ios}<h1 class="px-3 pt-2 pb-3 text-2xl font-semibold">
						{t("shell.navBar.a11y.me")}
					</h1>{/if}
				<ProfileLink
					id={data.ourProfileId}
					{@attach links.item("profile")}
				/>
				<AlbumsLink
					ourProfileId={data.ourProfileId}
					{@attach links.item("albums")}
				/>
				<span role="separator"></span>
				<AccountSettingsLink {@attach links.item("account")} />
				<AppSettingsLink {@attach links.item("app")} />
				<SignOutButton {@attach links.item("signOut")} />
				<span role="separator"></span>
				{#if ios}
					<details
						bind:open={projectOpen}
						class="mt-3 border-b border-border"
					>
						<summary
							class="min-h-12 cursor-pointer px-3 py-3 text-sm focus-visible:ring-2"
							{@attach links.item("project")}
						>
							{t("settings.me.projectCredits")}
						</summary>
						{#if projectOpen}<Socials {links} />{/if}
					</details>
				{:else}
					<Socials {links} />
				{/if}
				<span
					data-slot="me-version"
					translate="no"
					class="px-4 pt-2 pb-7 font-mono text-xs break-all whitespace-pre-wrap text-muted-foreground select-text"
				>
					{#if ios}
						{t(
							"settings.me.brandName",
						)}{#await releaseVersion then release}{release
								? ` · ${release}`
								: ""}{/await}
					{:else}{version}{/if}
				</span>
			</div>
		</div>
	</div>
</main>

<style>
	.me-ios > :global([data-slot="item"]) {
		min-height: 48px;
		border-width: 0 0 1px;
		border-color: var(--border);
		border-radius: 0;
	}
	.me-ios > :global([data-slot="item"]:first-of-type) {
		margin-bottom: 0.5rem;
	}
</style>
