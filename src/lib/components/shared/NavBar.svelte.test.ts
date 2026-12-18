// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { createAttachmentKey } from "svelte/attachments";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Profile } from "#lib/model/users/profiles.ts";

const OUR_ID = 100;
const OTHER_ID = 200;

const { getProfileMock, page, scrollCurrentScreenToTop, unread } = vi.hoisted(
	() => ({
		unread: { value: false },
		scrollCurrentScreenToTop: vi.fn(),
		getProfileMock: vi.fn<(profileId: number) => Promise<Profile>>(),
		page: {
			url: new URL("https://app.test/settings"),
			route: { id: "/(protected)/(navbar)/settings/(me)" },
		},
	}),
);

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("$app/state", () => ({ page }));
vi.mock("#lib/platform/status-bar-tap.ts", () => ({
	scrollCurrentScreenToTop,
}));
vi.mock("#lib/api/users/profiles.ts", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/api/users/profiles.ts")>()),
	getProfile: getProfileMock,
}));
vi.mock("#lib/chat/conversations-context.svelte.ts", () => ({
	getOrCreateConversationsState: () => ({
		get hasUnread() {
			return unread.value;
		},
	}),
}));
vi.mock("#lib/interest/taps-state.svelte.ts", () => ({
	getTapsState: () => ({ hasUnseen: false }),
}));
const { incomingViews } = vi.hoisted(() => ({
	incomingViews: { value: false },
}));
vi.mock("#lib/interest/profile-view-badge.svelte.ts", () => ({
	getProfileViewBadge: () => ({
		get hasUnseen() {
			return incomingViews.value;
		},
	}),
}));
vi.mock("#lib/util/media.ts", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/util/media.ts")>()),
	profileMediaUrl: ({ mediaHash }: { mediaHash: string }) =>
		`https://cdn.test/${mediaHash}`,
}));

import { mergeProfileEditIntoCaches } from "#lib/api/users/profiles.ts";
import { PSEUDO_MESSAGE } from "#lib/i18n/fixtures/pseudo-message.ts";
import { setLocale, SOURCE_LOCALE } from "#lib/i18n/index.ts";
import { noteSoftKeyboardOpen } from "#lib/platform/soft-keyboard.svelte.ts";
import { runningOn } from "#lib/test/platform.ts";
import { resetDockSection } from "./dock-section.ts";
import NavBar from "./NavBar.svelte";

function medias(...mediaHashes: string[]): Profile["medias"] {
	return mediaHashes.map((mediaHash) => ({
		mediaHash,
		type: 0,
		state: 1,
		reason: null,
		takenOnGrindr: false,
		createdAt: 0,
	}));
}

function profileWith(photos: Profile["medias"]): Profile {
	return { profileId: OUR_ID, medias: photos } as unknown as Profile;
}

function avatarSrc(container: HTMLElement): string | null {
	return (
		container
			.querySelector('a[data-dock-tab="you"] img')
			?.getAttribute("src") ?? null
	);
}

async function renderedAvatar(container: HTMLElement): Promise<string | null> {
	return await vi.waitFor(() => {
		const src = avatarSrc(container);
		if (src === null) throw new Error("avatar not rendered yet");
		return src;
	});
}

beforeEach(() => {
	getProfileMock.mockReset();
	runningOn("windows");
});

afterEach(async () => {
	cleanup();
	await setLocale({ locale: SOURCE_LOCALE });
});

function tabNames() {
	const navigation = screen.getByRole("navigation");
	return {
		navigation: navigation.getAttribute("aria-label"),
		links: screen
			.getAllByRole("link")
			.map(
				(link) =>
					link.getAttribute("aria-label") ?? link.textContent.trim(),
			),
	};
}

describe("NavBar", () => {
	beforeEach(() => {
		getProfileMock.mockResolvedValue(profileWith(medias()));
	});

	it.each(["ios", "windows"] as const)(
		"marks Activity for a new profile view on %s",
		(os) => {
			runningOn(os);
			incomingViews.value = true;
			try {
				const { container } = render(NavBar, {
					props: { ourProfileId: OUR_ID },
				});
				const activity = container.querySelector(
					'[data-dock-tab="activity"]',
				);
				expect(activity?.getAttribute("data-unread")).toBe("true");
				expect(
					activity?.querySelector('[data-slot="navbar-badge"]'),
				).not.toBeNull();
				expect(
					container
						.querySelector('[data-dock-tab="inbox"]')
						?.getAttribute("data-unread"),
				).not.toBe("true");
			} finally {
				incomingViews.value = false;
			}
		},
	);

	it("names the main navigation and its tabs", () => {
		render(NavBar, { props: { ourProfileId: OUR_ID } });

		expect(tabNames()).toEqual({
			navigation: "Main",
			links: ["Browse", "Activity", "Inbox", "You"],
		});
	});

	it("hands the attachments it is given to the navigation it renders", () => {
		const attached = vi.fn();
		render(NavBar, {
			props: { ourProfileId: OUR_ID, [createAttachmentKey()]: attached },
		});

		const navigation = screen.getByRole("navigation");
		expect(attached).toHaveBeenCalledExactlyOnceWith(navigation);
		expect(navigation.dataset.slot).toBe("navbar");
	});

	it("renames the navigation and its tabs when the locale changes", async () => {
		render(NavBar, { props: { ourProfileId: OUR_ID } });

		await setLocale({ locale: "en-XA" });

		const { navigation, links } = tabNames();
		expect(navigation).toMatch(PSEUDO_MESSAGE);
		expect(links).toHaveLength(4);
		for (const link of links) expect(link).toMatch(PSEUDO_MESSAGE);
	});

	describe("with a conversation open in the split view", () => {
		beforeEach(() => {
			page.route.id = "/(protected)/chat/[conversationId]";
		});

		afterEach(() => {
			page.route.id = "/(protected)/(navbar)/settings/(me)";
		});

		it("keeps Inbox as the current section and the resting Tab stop without lighting it up", async () => {
			render(NavBar, { props: { ourProfileId: OUR_ID } });
			const inbox = screen.getByRole("link", { name: "Inbox" });

			expect(
				screen
					.getAllByRole("link")
					.filter((link) => link.hasAttribute("aria-current")),
			).toEqual([inbox]);
			expect(inbox.getAttribute("aria-current")).toBe("page");
			expect(inbox.dataset.active).toBe("false");
			await vi.waitFor(() =>
				expect(inbox.getAttribute("tabindex")).toBe("0"),
			);
			expect(
				screen
					.getByRole("link", { name: "Browse" })
					.getAttribute("tabindex"),
			).toBe("-1");
		});
	});
});

describe("iOS dock selection", () => {
	beforeEach(() => {
		getProfileMock.mockResolvedValue(profileWith(medias()));
		runningOn("ios");
		resetDockSection();
	});

	afterEach(() => {
		page.route.id = "/(protected)/(navbar)/settings/(me)";
	});

	function selected() {
		return screen
			.getAllByRole("link")
			.filter((link) => link.dataset.active === "true")
			.map((link) => link.getAttribute("aria-label"));
	}

	it("keeps You selected on a nested settings screen", () => {
		page.route.id = "/(protected)/(navbar)/settings/(subpage)/app/display";
		render(NavBar, { props: { ourProfileId: OUR_ID } });

		expect(selected()).toEqual(["You"]);
		expect(
			screen
				.getByRole("link", { name: "You" })
				.getAttribute("aria-current"),
		).toBe("page");
	});

	it("keeps the originating tab selected on a profile", () => {
		page.route.id = "/(protected)/(navbar)/interest/taps";
		const { unmount } = render(NavBar, { props: { ourProfileId: OUR_ID } });
		expect(selected()).toEqual(["Activity"]);
		unmount();

		page.route.id = "/(protected)/(navbar)/profile/[profileId]";
		render(NavBar, { props: { ourProfileId: OUR_ID } });
		expect(selected()).toEqual(["Activity"]);
	});
});

describe("dock icons", () => {
	beforeEach(() => {
		getProfileMock.mockResolvedValue(profileWith(medias()));
		resetDockSection();
		page.route.id = "/(protected)/(navbar)/(root)";
	});

	afterEach(() => {
		page.route.id = "/(protected)/(navbar)/settings/(me)";
	});

	function icons(container: HTMLElement) {
		return Object.fromEntries(
			["browse", "activity", "inbox"].map((tab) => [
				tab,
				container
					.querySelector(`a[data-dock-tab="${tab}"] svg`)
					?.innerHTML.trim(),
			]),
		);
	}

	it("draws the same glyphs on iOS and the other platforms", () => {
		runningOn("ios");
		const ios = render(NavBar, { props: { ourProfileId: OUR_ID } });
		const iosIcons = icons(ios.container);
		ios.unmount();

		runningOn("android");
		const android = render(NavBar, { props: { ourProfileId: OUR_ID } });
		const androidIcons = icons(android.container);

		for (const markup of Object.values(iosIcons))
			expect(markup).toBeTruthy();
		expect(androidIcons).toEqual(iosIcons);
	});

	it("fills only the active tab's glyph", () => {
		runningOn("ios");
		const { container } = render(NavBar, {
			props: { ourProfileId: OUR_ID },
		});
		const active = icons(container);
		cleanup();
		page.route.id = "/(protected)/(navbar)/interest/taps";
		const other = render(NavBar, { props: { ourProfileId: OUR_ID } });
		const inactive = icons(other.container);

		expect(active.browse).not.toEqual(inactive.browse);
		expect(active.inbox).toEqual(inactive.inbox);
		expect(active.activity).not.toEqual(inactive.activity);
	});

	it("places the unread badge identically on every platform", () => {
		unread.value = true;
		try {
			const badge = (platform: "ios" | "android") => {
				runningOn(platform);
				const { container, unmount } = render(NavBar, {
					props: { ourProfileId: OUR_ID },
				});
				const node = container.querySelector(
					'a[data-dock-tab="inbox"] [data-slot="navbar-badge"]',
				);
				const result = {
					className: node?.getAttribute("class"),
					besideIcon:
						node?.parentElement?.querySelector("svg") !== null,
				};
				unmount();
				return result;
			};
			const ios = badge("ios");
			expect(ios.className).toBeTruthy();
			expect(ios.besideIcon).toBe(true);
			expect(badge("android")).toEqual(ios);
		} finally {
			unread.value = false;
		}
	});
});

describe("navbar avatar", () => {
	it("shows the new main photo once our profile photos are saved", async () => {
		getProfileMock.mockResolvedValue(profileWith(medias("first")));
		const { container } = render(NavBar, {
			props: { ourProfileId: OUR_ID },
		});
		expect(await renderedAvatar(container)).toBe("https://cdn.test/first");

		mergeProfileEditIntoCaches({
			cacheProfileId: OUR_ID,
			patch: { medias: medias("second", "first") },
		});

		await vi.waitFor(() =>
			expect(avatarSrc(container)).toBe("https://cdn.test/second"),
		);
		expect(getProfileMock).toHaveBeenCalledTimes(1);
	});

	it("ignores photo edits to another profile", async () => {
		getProfileMock.mockResolvedValue(profileWith(medias("first")));
		const { container } = render(NavBar, {
			props: { ourProfileId: OUR_ID },
		});
		expect(await renderedAvatar(container)).toBe("https://cdn.test/first");

		mergeProfileEditIntoCaches({
			cacheProfileId: OTHER_ID,
			patch: { medias: medias("theirs") },
		});
		await tick();

		expect(avatarSrc(container)).toBe("https://cdn.test/first");
	});

	it("keeps the saved photos when the first profile fetch answers later", async () => {
		const { promise, resolve } = Promise.withResolvers<Profile>();
		getProfileMock.mockReturnValue(promise);
		const { container } = render(NavBar, {
			props: { ourProfileId: OUR_ID },
		});
		await tick();

		mergeProfileEditIntoCaches({
			cacheProfileId: OUR_ID,
			patch: { medias: medias("saved") },
		});
		expect(await renderedAvatar(container)).toBe("https://cdn.test/saved");

		resolve(profileWith(medias("stale")));
		await promise;
		await tick();

		expect(avatarSrc(container)).toBe("https://cdn.test/saved");
	});
});

describe("navbar under the soft keyboard", () => {
	beforeEach(() => {
		getProfileMock.mockResolvedValue(profileWith(medias("first")));
	});

	afterEach(() => {
		noteSoftKeyboardOpen(false);
	});

	it("steps aside while the keyboard shrinks the page and comes back once it closes", async () => {
		runningOn("android");
		render(NavBar, { props: { ourProfileId: OUR_ID } });
		const nav = screen.getByRole("navigation", { name: "Main" });
		expect(nav.hidden).toBe(false);

		noteSoftKeyboardOpen(true);
		await tick();
		expect(nav.hidden).toBe(true);

		noteSoftKeyboardOpen(false);
		await tick();
		expect(nav.hidden).toBe(false);
	});
});

describe("per-tab navigation stacks", () => {
	beforeEach(async () => {
		getProfileMock.mockResolvedValue(profileWith(medias()));
		runningOn("ios");
		resetDockSection();
		const { resetTabStacks } = await import("./tab-stacks.ts");
		resetTabStacks();
		const { goto } = await import("$app/navigation");
		vi.mocked(goto).mockReset();
		vi.mocked(goto).mockImplementation((target) => {
			page.url = new URL(String(target), "https://app.test");
			return Promise.resolve();
		});
	});

	afterEach(() => {
		page.url = new URL("https://app.test/settings");
		page.route.id = "/(protected)/(navbar)/settings/(me)";
	});

	it("returns You to the nested screen it was left on, with its parent behind it for Back", async () => {
		const { recordTabVisit } = await import("./tab-stacks.ts");
		recordTabVisit({ tab: "you", href: "/settings", roots: ["/settings"] });
		recordTabVisit({
			tab: "you",
			href: "/settings/app",
			roots: ["/settings"],
		});

		page.url = new URL("https://app.test/chat");
		page.route.id = "/(protected)/chat";
		render(NavBar, { props: { ourProfileId: OUR_ID } });
		screen.getByRole("link", { name: "You" }).click();

		const { goto } = await import("$app/navigation");
		await vi.waitFor(() => expect(goto).toHaveBeenCalledTimes(2));
		expect(vi.mocked(goto).mock.calls.map(([href]) => href)).toEqual([
			"/settings",
			"/settings/app",
		]);
	});

	it("opens a tab with no remembered screen at its root as before", async () => {
		page.url = new URL("https://app.test/chat");
		page.route.id = "/(protected)/chat";
		render(NavBar, { props: { ourProfileId: OUR_ID } });
		const you = screen.getByRole("link", { name: "You" });
		let preventedByNavBar: boolean | undefined;
		const stopJsdomNavigation = (event: Event) => {
			preventedByNavBar = event.defaultPrevented;
			event.preventDefault();
		};
		window.addEventListener("click", stopJsdomNavigation);
		you.dispatchEvent(
			new MouseEvent("click", { bubbles: true, cancelable: true }),
		);
		window.removeEventListener("click", stopJsdomNavigation);

		const { goto } = await import("$app/navigation");
		expect(goto).not.toHaveBeenCalled();
		expect(preventedByNavBar).toBe(false);
	});

	it("does not turn a Right Now to Browse tap into Back when Browse is at its root", async () => {
		const { recordTabVisit } = await import("./tab-stacks.ts");
		recordTabVisit({ tab: "browse", href: "/", roots: ["/"] });

		page.url = new URL("https://app.test/right-now");
		page.route.id = "/(protected)/(navbar)/right-now";
		render(NavBar, { props: { ourProfileId: OUR_ID } });

		const browse = screen.getByRole("link", { name: "Browse" });
		let preventedByNavBar: boolean | undefined;
		const stopJsdomNavigation = (event: Event) => {
			preventedByNavBar = event.defaultPrevented;
			event.preventDefault();
		};
		window.addEventListener("click", stopJsdomNavigation, { once: true });
		browse.click();

		const { goto } = await import("$app/navigation");
		expect(preventedByNavBar).toBe(false);
		expect(goto).not.toHaveBeenCalled();
	});
});

describe("dock positioning", () => {
	beforeEach(() => {
		getProfileMock.mockResolvedValue(profileWith(medias()));
		resetDockSection();
	});

	afterEach(() => {
		page.route.id = "/(protected)/(navbar)/settings/(me)";
	});

	const ROUTES = [
		"/(protected)/(navbar)",
		"/(protected)/(navbar)/interest/taps",
		"/(protected)/chat",
		"/(protected)/(navbar)/profile/[profileId]",
		"/(protected)/(navbar)/settings/(me)",
		"/(protected)/(navbar)/settings/(subpage)/app/display",
	];

	it.each(["ios", "android"] as const)(
		"pins the %s dock to the same bottom edge on every screen",
		(platform) => {
			runningOn(platform);
			const placements = ROUTES.map((route) => {
				page.route.id = route;
				const { unmount } = render(NavBar, {
					props: { ourProfileId: OUR_ID },
				});
				const nav = screen.getByRole("navigation");
				const classes = [...nav.classList].filter((name) =>
					["fixed", "bottom-0", "pb-fixed-nav", "px-safe"].includes(
						name,
					),
				);
				unmount();
				return classes.sort().join(" ");
			});
			expect(new Set(placements).size).toBe(1);
			expect(placements[0]).toBe("bottom-0 fixed pb-fixed-nav px-safe");
		},
	);
});

describe("iOS dock integration", () => {
	afterEach(() => {
		delete document.documentElement.dataset.textScaleTier;
		resetDockSection();
	});

	it("retains accessible names and the active-tab scroll action in icon-only mode", () => {
		runningOn("ios");
		getProfileMock.mockResolvedValue(profileWith(medias()));
		scrollCurrentScreenToTop.mockClear();
		document.documentElement.dataset.textScaleTier = "accessibility";

		render(NavBar, { props: { ourProfileId: OUR_ID } });
		expect(screen.getByRole("toolbar").dataset.labelMode).toBe("icon");
		expect(tabNames().links).toEqual([
			"Browse",
			"Activity",
			"Inbox",
			"You",
		]);

		const you = screen.getByRole("link", { name: "You", current: "page" });
		you.click();
		expect(scrollCurrentScreenToTop).toHaveBeenCalledTimes(1);
	});
});
