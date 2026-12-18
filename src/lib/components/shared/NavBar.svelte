<script lang="ts">
	import { goto } from "$app/navigation";
	import { page } from "$app/state";
	import ChatCircleIcon from "phosphor-svelte/lib/ChatCircleIcon";
	import LightningIcon from "phosphor-svelte/lib/LightningIcon";
	import SquaresFourIcon from "phosphor-svelte/lib/SquaresFourIcon";
	import UserIcon from "phosphor-svelte/lib/UserIcon";
	import { untrack } from "svelte";
	import type { HTMLAttributes } from "svelte/elements";

	import { getProfile, onProfileEdit } from "#lib/api/users/profiles.ts";
	import {
		preferencesLoaded,
		preferencesSnapshot,
	} from "#lib/app-data/preferences.svelte.ts";
	import { getOrCreateConversationsState } from "#lib/chat/conversations-context.svelte.ts";
	import BrokenUserAvatar from "#lib/components/profile/BrokenUserAvatar.svelte";
	import UserAvatar from "#lib/components/profile/UserAvatar.svelte";
	import {
		dockSectionForRoute,
		type DockTab,
		dockTabForRoute,
	} from "#lib/components/shared/dock-section.ts";
	import { claimNavOwnership } from "#lib/components/shared/nav-owner.svelte.ts";
	import ProgressiveBlur from "#lib/components/shared/ProgressiveBlur.svelte";
	import {
		recordTabVisit,
		replayTabStack,
		tabRestorePlan,
	} from "#lib/components/shared/tab-stacks.ts";
	import { Badge } from "#lib/components/ui/badge/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { getProfileViewBadge } from "#lib/interest/profile-view-badge.svelte.ts";
	import { getTapsState } from "#lib/interest/taps-state.svelte.ts";
	import { appLockStatus } from "#lib/platform/app-lock.svelte.ts";
	import { startNativeGlassDock } from "#lib/platform/native-glass-dock.ts";
	import { currentPlatform } from "#lib/platform/os.ts";
	import { softKeyboardShrinksPage } from "#lib/platform/soft-keyboard.svelte.ts";
	import { scrollCurrentScreenToTop } from "#lib/platform/status-bar-tap.ts";
	import {
		navLabelMode,
		textScaleTierNow,
	} from "#lib/platform/text-scale-tier.svelte.ts";
	import { effectiveAppearance } from "#lib/theme/appearance-mode.ts";
	import { returnTo } from "#lib/util/history.ts";
	import { isWithin } from "#lib/util/pathname.ts";
	import { isPlainClick } from "#lib/util/plain-click.ts";
	import { RovingFocusState } from "#lib/util/roving-focus-state.svelte.ts";
	import { bottomChrome } from "#lib/util/screen-chrome.svelte.ts";

	let {
		ourProfileId,
		...attachments
	}: { ourProfileId: number } & Pick<HTMLAttributes<HTMLElement>, symbol> =
		$props();

	const TABS = ["browse", "activity", "inbox", "you"] as const;
	const labelMode = $derived(navLabelMode(textScaleTierNow()));
	let dock = $state<HTMLDivElement>();
	const ios = currentPlatform() === "ios";
	const nativeEnabled = () =>
		preferencesLoaded() &&
		preferencesSnapshot().appearance.nativeGlass &&
		!appLockStatus().enabled &&
		!softKeyboardShrinksPage();
	// Only one mounted dock drives the native glass at a time (nav-owner).
	const ownership = claimNavOwnership();
	$effect(() => ownership.release);
	$effect(() => {
		if (!ios || !dock || !ownership.owns || !nativeEnabled()) return;
		return startNativeGlassDock(
			dock,
			() => {
				const { appearance, appearanceMode } = preferencesSnapshot();
				return effectiveAppearance(appearance, appearanceMode);
			},
			nativeEnabled,
		);
	});

	let myProfilePhotos = $state(
		untrack(() =>
			getProfile(ourProfileId).then((profile) => profile.medias),
		),
	);

	$effect(() =>
		onProfileEdit(({ profileId, patch }) => {
			if (profileId !== ourProfileId || patch.medias === undefined)
				return;
			myProfilePhotos = Promise.resolve(patch.medias);
		}),
	);

	const conversations = untrack(() =>
		getOrCreateConversationsState(ourProfileId),
	);
	const hasUnread = $derived(conversations.hasUnread);

	const taps = untrack(() => getTapsState(ourProfileId));
	const profileViews = untrack(() => getProfileViewBadge(ourProfileId));
	const hasUnseenActivity = $derived(
		taps.hasUnseen || profileViews.hasUnseen,
	);

	// Data-active highlight. A conversation in the desktop split view keeps
	// Inbox as the current section without lighting it up.
	const currentTab = $derived(
		page.route.id === "/(protected)/chat/[conversationId]"
			? null
			: dockTabForRoute(page.route.id),
	);

	// Exactly one section is always current, including nested settings and
	// shared screens such as a profile, so the dock never loses its selection.
	const currentSection = $derived(dockSectionForRoute(page.route.id));

	// Each tab keeps its own navigation stack (tab-stacks.ts): record every
	// screen against the section it belongs to, so switching away and back
	// returns to the screen the tab was left on.
	const TAB_ROOTS: Record<DockTab, readonly string[]> = {
		browse: ["/"],
		activity: [
			"/right-now",
			"/interest",
			"/interest/taps",
			"/interest/views",
		],
		inbox: ["/chat"],
		you: ["/settings"],
	};
	$effect(() => {
		recordTabVisit({
			tab: currentSection,
			href: page.url.pathname + page.url.search,
			roots: TAB_ROOTS[currentSection],
		});
	});

	const referenceTabs = [
		{
			key: "browse",
			href: "/",
			icon: SquaresFourIcon,
			label: "shell.navBar.tabs.browse",
		},
		{
			key: "activity",
			href: "/right-now",
			icon: LightningIcon,
			label: "shell.navBar.tabs.activity",
		},
		{
			key: "inbox",
			href: "/chat",
			icon: ChatCircleIcon,
			label: "shell.navBar.tabs.inbox",
		},
		{
			key: "you",
			href: "/settings",
			icon: UserIcon,
			label: "shell.navBar.tabs.you",
		},
	] as const;
	const referenceFocus = new RovingFocusState({
		keys: () => referenceTabs.map(({ key }) => key),
		orientation: "horizontal",
		wrap: "loop",
		restingKey: () => currentSection,
	});

	const tabs = new RovingFocusState({
		keys: () => TABS,
		orientation: "horizontal",
		wrap: "loop",
		restingKey: () => currentSection,
	});

	function tabNavigation({
		tab,
		href,
		landsOn = href,
	}: {
		tab: DockTab;
		href: string;
		landsOn?: string;
	}) {
		return (event: MouseEvent) => {
			if (!isPlainClick(event)) return;

			if (tab !== currentSection) {
				const plan = tabRestorePlan({ tab, home: landsOn });
				if (plan) {
					event.preventDefault();
					void replayTabStack({
						plan,
						go: (target) => goto(target),
						current: () => page.url.pathname + page.url.search,
					});
					return;
				}
				// The root path is an ancestor of every route, not evidence that
				// this is a repeat tap on Browse. Let the actual tab link navigate
				// normally, rather than traversing stale back-history to root.
				return;
			}

			const current = page.url.pathname;
			if (current === landsOn) {
				event.preventDefault();
				if (ios && href === "/") {
					window.dispatchEvent(new Event("nightgilt-browse-top"));
				} else if (ios) {
					scrollCurrentScreenToTop();
				}
				return;
			}
			if (!isWithin({ pathname: current, root: href })) return;

			event.preventDefault();
			returnTo(landsOn);
		};
	}
</script>

{#snippet label(text: string)}
	<span class="label" data-label={text}>
		<span
			data-slot="navbar-tab-label"
			class="max-w-full text-center break-words whitespace-normal"
			>{text}</span
		>
	</span>
{/snippet}

{#if ios}
	<nav
		{...attachments}
		data-slot="navbar"
		aria-label={t("shell.navBar.a11y.navigation")}
		class="reference-rail fixed inset-x-0 bottom-0 z-50 px-safe pb-fixed-nav"
		hidden={softKeyboardShrinksPage()}
		{@attach bottomChrome}
	>
		<div
			role="toolbar"
			aria-label={t("shell.navBar.a11y.sections")}
			data-slot="navbar-dock"
			data-label-mode={labelMode}
			class="reference-tabs mx-auto grid max-w-120 grid-cols-4"
			bind:this={dock}
			{@attach referenceFocus.container}
		>
			{#each referenceTabs as { key, href, icon: Icon, label: tabLabel } (key)}
				<a
					{href}
					data-dock-tab={key}
					aria-current={currentSection === key ? "page" : undefined}
					data-active={currentSection === key}
					data-unread={(key === "activity" && hasUnseenActivity) ||
						(key === "inbox" && hasUnread)}
					aria-label={t(tabLabel)}
					onclick={tabNavigation({ tab: key, href })}
					{@attach referenceFocus.item(key)}
				>
					<span class="relative">
						<Icon
							aria-hidden="true"
							weight={currentSection === key ? "fill" : "regular"}
							class="size-6"
						/>
						{#if (key === "activity" && hasUnseenActivity) || (key === "inbox" && hasUnread)}
							<Badge
								data-slot="navbar-badge"
								class="absolute -end-1 -top-0.5 size-2 rounded-full p-0"
							/>
						{/if}
					</span>
					{@render label(t(tabLabel))}
				</a>
			{/each}
		</div>
	</nav>
{:else}
	<ProgressiveBlur
		{...attachments}
		data-slot="navbar"
		direction="bottomToTop"
		tag="nav"
		aria-label={t("shell.navBar.a11y.navigation")}
		class={[
			"fixed bottom-0 z-50 w-full pt-2 px-safe pb-fixed-nav",
			{ "floating-ios-nav": ios },
		]}
		bgClass={ios
			? undefined
			: "bg-linear-to-t from-background to-transparent"}
		hidden={softKeyboardShrinksPage()}
		{@attach bottomChrome}
	>
		<div
			role="toolbar"
			aria-label={t("shell.navBar.a11y.sections")}
			data-slot="navbar-dock"
			data-label-mode={labelMode}
			class={[
				"dock flex items-center justify-center",
				{ "ios-dock": ios },
			]}
			bind:this={dock}
			{@attach tabs.container}
		>
			<div class="links contents">
				<a
					href="/"
					data-dock-tab="browse"
					aria-label={t("shell.navBar.tabs.browse")}
					data-active={currentTab === "browse"}
					aria-current={currentSection === "browse"
						? "page"
						: undefined}
					onclick={tabNavigation({ tab: "browse", href: "/" })}
					{@attach tabs.item("browse")}
				>
					<SquaresFourIcon
						aria-hidden="true"
						weight={currentTab === "browse" ? "fill" : "regular"}
						class="size-6"
					/>
					{@render label(t("shell.navBar.tabs.browse"))}
				</a>
				<a
					href="/interest"
					data-dock-tab="activity"
					data-unread={hasUnseenActivity}
					aria-label={t("shell.navBar.tabs.activity")}
					data-active={currentTab === "activity"}
					aria-current={currentSection === "activity"
						? "page"
						: undefined}
					onclick={tabNavigation({
						tab: "activity",
						href: "/interest",
						landsOn: "/interest/taps",
					})}
					{@attach tabs.item("activity")}
				>
					<span class="relative">
						<LightningIcon
							aria-hidden="true"
							weight={currentTab === "activity"
								? "fill"
								: "regular"}
							class="size-6"
						/>
						{#if hasUnseenActivity}
							<Badge
								data-slot="navbar-badge"
								class="absolute -end-1 -top-0.5 size-2 rounded-full p-0"
							/>
						{/if}
					</span>
					{@render label(t("shell.navBar.tabs.activity"))}
				</a>
				<a
					href="/chat"
					data-dock-tab="inbox"
					data-unread={hasUnread}
					aria-label={t("shell.navBar.tabs.inbox")}
					data-active={currentTab === "inbox"}
					aria-current={currentSection === "inbox"
						? "page"
						: undefined}
					onclick={tabNavigation({ tab: "inbox", href: "/chat" })}
					{@attach tabs.item("inbox")}
				>
					<span class="relative">
						<ChatCircleIcon
							aria-hidden="true"
							weight={currentTab === "inbox" ? "fill" : "regular"}
							class="size-6"
						/>
						{#if hasUnread}
							<Badge
								data-slot="navbar-badge"
								class="absolute -end-1 -top-0.5 size-2 rounded-full p-0"
							/>
						{/if}
					</span>
					{@render label(t("shell.navBar.tabs.inbox"))}
				</a>
			</div>
			<a
				href="/settings"
				data-dock-tab="you"
				data-active={currentTab === "you"}
				aria-label={t("shell.navBar.tabs.you")}
				aria-current={currentSection === "you" ? "page" : undefined}
				onclick={tabNavigation({ tab: "you", href: "/settings" })}
				{@attach tabs.item("you")}
			>
				{#if ios}
					<svg
						viewBox="0 0 24 24"
						aria-hidden="true"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						><circle cx="12" cy="12" r="9.4" /><circle
							cx="12"
							cy="9"
							r="3.1"
							fill={currentTab === "you"
								? "currentColor"
								: "none"}
						/><path
							d="M5.5 19c.8-3.5 3-5.2 6.5-5.2s5.7 1.7 6.5 5.2"
						/></svg
					>
				{:else}
					<span class="size-6 overflow-hidden rounded-full">
						{#await myProfilePhotos then photos}
							{@const mainPhoto = photos[0] as
								| { mediaHash: string }
								| undefined}
							<UserAvatar
								mediaHash={mainPhoto?.mediaHash ?? null}
								own
								class="size-full *:rounded-full"
								size="lg"
							/>
						{:catch}
							<BrokenUserAvatar />
						{/await}
					</span>
				{/if}
				{@render label(t("shell.navBar.tabs.you"))}
			</a>
		</div>
	</ProgressiveBlur>
{/if}

<style lang="postcss">
	@reference "$layout";

	.reference-rail {
		padding-inline: max(
			1rem,
			var(--safe-area-left),
			var(--safe-area-right)
		);
		pointer-events: none;
	}
	.reference-tabs {
		padding: 2px;
		border: 1px solid color-mix(in srgb, var(--foreground) 24%, transparent);
		border-radius: 9999px;
		background: color-mix(
			in srgb,
			var(--background) 70%,
			var(--glass-surface, var(--card))
		);
		box-shadow: 0 4px 16px rgb(0 0 0 / 0.2);
		pointer-events: auto;
	}
	@media (prefers-reduced-transparency: no-preference) {
		.reference-tabs {
			background: color-mix(
				in srgb,
				color-mix(
						in srgb,
						var(--background) 70%,
						var(--glass-surface, var(--card))
					)
					74%,
				transparent
			);
			--nightgilt-dock-backdrop: var(--bd-rail);
		}
	}
	/* WebKit can paint backdrop-filter as the element's square box on a
	   transformed or composited ancestor. Clip the pill so only the rounded
	   capsule is ever frosted, never a rectangle behind it. */
	.reference-tabs,
	.ios-dock {
		clip-path: inset(0 round 9999px);
	}
	.reference-tabs:global([data-native-painted]) {
		/* Leave the routing links and hit targets in place, but paint no fallback. */
		opacity: 0;
		--nightgilt-dock-backdrop: none;
	}
	.reference-rail a {
		display: flex;
		min-height: max(3.25rem, calc(1lh + var(--icon-unit, 4px) * 6 + 8px));
		min-width: 0;
		position: relative;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.125rem;
		font-family: -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
		font-size: 0.6875rem;
		color: var(--dock-foreground, var(--foreground));
		border-radius: 9999px;
	}
	@media (hover: hover) and (pointer: fine) {
		.reference-rail a:not([aria-current="page"]):hover {
			background: var(--secondary);
		}
	}
	.reference-rail a:not([aria-current="page"]):active {
		background: var(--secondary);
	}
	.reference-rail a[aria-current="page"] {
		color: var(--dock-accent, var(--primary));
		font-weight: 600;
		background: var(--dock-active, var(--secondary));
	}
	.reference-rail a:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
	}
	.dock {
		max-width: 30rem;
		margin-inline: auto;
		width: calc(100% - 0.75rem);
		min-height: max(4rem, calc(1lh + var(--icon-unit, 4px) * 6 + 8px));
		padding: 3px;
		border: 1px solid color-mix(in srgb, var(--foreground) 22%, transparent);
		border-radius: 2rem;
		background: var(--glass-surface, var(--card));
		box-shadow: 0 4px 14px rgb(0 0 0 / 0.16);
	}

	:global(.floating-ios-nav > .pblur-layer),
	:global(.floating-ios-nav > .pblur-scrim) {
		display: none;
	}

	.ios-dock {
		width: calc(100% - 1.75rem);
		max-width: 25rem;
		border-radius: 9999px;
		background: color-mix(
			in srgb,
			var(--glass-surface, var(--card)) 93%,
			transparent
		);
		--nightgilt-dock-backdrop: blur(16px);
	}

	.dock.ios-dock a[data-active="true"] {
		background: transparent;
	}

	@media (prefers-reduced-transparency: reduce) {
		.ios-dock {
			background: var(--glass-surface, var(--card));
			--nightgilt-dock-backdrop: none;
		}
	}

	.dock a {
		@apply relative inline-flex min-h-13 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-0.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-input/20 motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:shrink-0;
		font-family: -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
		font-size: 0.65625rem;
		color: var(--dock-foreground, var(--foreground));
	}

	.dock a :global(svg) {
		width: 1.5rem;
		height: 1.5rem;
	}

	.dock a[data-active="true"] {
		font-weight: 600;
		background: var(--dock-active, var(--secondary));
		color: var(--dock-accent, var(--foreground));
	}

	/* The active pill would otherwise swallow the hover tint. */
	:global([data-hover-pointer]) .dock a[data-active="true"]:hover {
		background: color-mix(
			in srgb,
			var(--dock-active, var(--secondary)) 88%,
			var(--foreground)
		);
	}

	.dock a:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
	}

	.dock:global([data-native-painted]) {
		background: transparent;
		border-color: transparent;
		box-shadow: none;
		--nightgilt-dock-backdrop: none;
	}
	.dock:global([data-native-painted]) a {
		opacity: 0;
	}

	.label {
		@apply flex max-w-full flex-col items-center;
	}

	/* §19 adaptive labels: icon-only at the accessibility text sizes. The
	   tab's aria-label still names it; the visible text is dropped so the
	   dock keeps one row and never covers the content it floats over. */
	[data-label-mode="icon"] .label {
		@apply sr-only;
	}

	.label::after {
		@apply invisible h-0 max-w-full overflow-hidden font-medium select-none;
		content: attr(data-label);
	}
</style>
