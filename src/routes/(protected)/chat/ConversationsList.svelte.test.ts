// @vitest-environment jsdom

import { encode } from "@msgpack/msgpack";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import { setPreferences } from "#lib/app-data/preferences.svelte.ts";
import { Drafts } from "#lib/chat/drafts.svelte.ts";
import { rightClick } from "#lib/test/context-menu.ts";
import { resetPlatform, runningOn } from "#lib/test/platform.ts";
import type { Conversation } from "#lib/model/messaging/conversations.ts";

const { fakeConversations, scrollTopClasses } = vi.hoisted(() => ({
	scrollTopClasses: [] as unknown[],
	fakeConversations: {
		ourProfileId: 0,
		entries: [] as Conversation[],
		loading: false,
		error: null,
		refreshing: false,
		refreshFailed: false,
		nextPage: null as number | null,
		filters: { filtered: false },
		paging: {},
		scrollY: 0,
		drafts: null as Drafts | null,
		noteListViewed: () => {},
	},
}));

vi.mock("$app/navigation", () => ({
	afterNavigate: () => {},
	beforeNavigate: () => {},
}));
vi.mock("$app/state", () => ({
	page: { params: {}, url: new URL("http://localhost/chat") },
}));
vi.mock("#lib/chat/conversations-context.svelte.ts", () => ({
	getConversations: () => fakeConversations,
}));
vi.mock("#lib/app-data/index.ts", () => ({
	existsAppDataFile: () => Promise.resolve(true),
	readAppDataFile: () => Promise.resolve(encode({})),
	writeAppDataFileAtomic: () => Promise.resolve(),
}));
vi.mock("#lib/haptics.ts", () => ({ playHaptic: () => {} }));
vi.mock("#lib/util/deleted-pages.ts", () => ({ leaveDeletedPages: () => {} }));
vi.mock("#lib/util/scroll-restore.svelte.ts", () => ({
	restoreScrollOnce: () => {},
}));
vi.mock("#lib/components/feedback/DataRefreshControl.svelte", () => ({
	default: () => {},
}));
vi.mock("#lib/components/shared/ScrollToTopButton.svelte", () => ({
	default: (_anchor: unknown, props: { class?: unknown }) => {
		scrollTopClasses.push(props.class);
	},
}));
vi.mock("./filters/ConversationsFilters.svelte", () => ({ default: () => {} }));
vi.mock("./ConversationsPagingTail.svelte", () => ({ default: () => {} }));
vi.mock("./DeleteConversationsDialog.svelte", () => ({ default: () => {} }));
vi.mock("#lib/chat/inbox-saved-search.ts", () => ({
	savedSearchHits: ({
		query,
		conversationIds,
	}: {
		query: string;
		conversationIds: readonly string[];
	}) =>
		Promise.resolve(
			query === "orchid"
				? new Set(conversationIds.filter((id) => id === "saved:0"))
				: new Set<string>(),
		),
}));
vi.mock("./mount-queue", () => ({
	MountQueue: class {
		add() {
			return { promote: () => {}, cancel: () => {} };
		}
		destroy() {}
	},
}));

import ConversationsList from "./ConversationsList.svelte";

const EAGER_ROWS = 10;
const LAZY_ROWS = 2;
const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]";
const PHONE_QUERY = "(width < 560px)";

class InertIntersectionObserver {
	observe() {}
	unobserve() {}
	disconnect() {}
}

function conversation(conversationId: string): Conversation {
	return {
		type: "full_conversation_v1",
		data: {
			conversationId,
			name: `Someone ${conversationId}`,
			participants: [
				{
					profileId: 2,
					primaryMediaHash: null,
					lastOnline: null,
					onlineUntil: null,
					distanceMetres: null,
					position: null,
					isInAList: false,
					hasDatingPotential: false,
				},
			],
			lastActivityTimestamp: 1_000_000,
			unreadCount: 0,
			preview: null,
			muted: false,
			pinned: false,
			favorite: false,
			rightNow: "NOT_ACTIVE",
			onlineUntil: null,
			hasUnreadThrob: false,
		},
	};
}

function useWidth(layout: "phone" | "wide") {
	vi.spyOn(window, "matchMedia").mockImplementation(
		(query) =>
			({
				matches: layout === "phone" && query === PHONE_QUERY,
				media: query,
				onchange: null,
				addEventListener: () => {},
				removeEventListener: () => {},
				addListener: () => {},
				removeListener: () => {},
				dispatchEvent: () => false,
			}) as MediaQueryList,
	);
}

async function mountInbox({
	count = EAGER_ROWS + LAZY_ROWS,
	nextPage = null,
}: { count?: number; nextPage?: number | null } = {}): Promise<HTMLElement> {
	fakeConversations.entries = Array.from({ length: count }, (_, at) =>
		conversation(`a:${at}`),
	);
	fakeConversations.nextPage = nextPage;
	render(ConversationsList);
	await tick();
	return screen.getByRole("grid", { name: "Inbox" });
}

function ownerOf(element: Element): Element | null {
	for (
		let node = element.parentElement;
		node !== null;
		node = node.parentElement
	)
		if (node.hasAttribute("role") || node.matches(FOCUSABLE)) return node;
	return null;
}

function ownerRoles(selector: string): (string | null)[] {
	return [...document.querySelectorAll(selector)].map(
		(element) => ownerOf(element)?.getAttribute("role") ?? null,
	);
}

beforeEach(() => {
	runningOn("linux");
	fakeConversations.drafts = new Drafts();
	vi.stubGlobal("IntersectionObserver", InertIntersectionObserver);
});

afterEach(() => {
	cleanup();
	fakeConversations.ourProfileId = 0;
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	resetPlatform();
});

describe("the inbox scroll-to-top button", () => {
	it.each(["ios", "android", "linux"] as const)(
		"sits clear of the dock on %s",
		async (platform) => {
			runningOn(platform);
			useWidth("phone");
			scrollTopClasses.length = 0;
			await mountInbox();
			expect(scrollTopClasses).toEqual(["bottom-nav-clear"]);
		},
	);
});

describe.each(["wide", "phone"] as const)("the inbox grid, %s", (layout) => {
	beforeEach(() => useWidth(layout));

	it("draws one row per conversation, placeholders included", async () => {
		const grid = await mountInbox();

		expect(
			grid.querySelectorAll('[data-slot="conversation-placeholder"]'),
		).toHaveLength(LAZY_ROWS);
		expect(grid.querySelectorAll('[role="row"]')).toHaveLength(
			EAGER_ROWS + LAZY_ROWS,
		);
	});

	it("puts each cell straight in its row, with nothing focusable between", async () => {
		await mountInbox();

		const cellOwners = ownerRoles('[role="gridcell"]');
		expect(cellOwners.length).toBeGreaterThan(EAGER_ROWS + LAZY_ROWS);
		expect(new Set(cellOwners)).toEqual(new Set(["row"]));
	});

	it("puts each row straight in the grid", async () => {
		await mountInbox();

		expect(new Set(ownerRoles('[role="row"]'))).toEqual(new Set(["grid"]));
	});
});

describe("the inbox grid's row count", () => {
	it("stays open while more conversations can load", async () => {
		const grid = await mountInbox({ nextPage: 2 });

		expect(grid.getAttribute("aria-rowcount")).toBe("-1");
	});

	it("is left to the drawn rows once every conversation has loaded", async () => {
		const grid = await mountInbox({ nextPage: null });

		expect(grid.hasAttribute("aria-rowcount")).toBe(false);
	});
});

it("offers a named way to manage hidden conversations in Inbox", () => {
	render(ConversationsList);
	expect(
		screen.getByRole("button", { name: "Hidden conversations" }),
	).toBeTruthy();
});

it("hides a chat locally and restores it from the named Inbox dialog", async () => {
	fakeConversations.ourProfileId = 42;
	await setPreferences({ hiddenInbox: null });
	const grid = await mountInbox({ count: 2 });
	const first = grid.querySelector('[data-conversation-id="a:0"]');
	expect(first).not.toBeNull();
	await rightClick(
		first!.querySelector('[data-slot="context-menu-trigger"]')!,
	);
	await fireEvent.click(
		await screen.findByRole("menuitem", { name: "Hide from Inbox" }),
	);
	await waitFor(() =>
		expect(grid.querySelector('[data-conversation-id="a:0"]')).toBeNull(),
	);
	expect(fakeConversations.entries).toHaveLength(2);
	expect(grid.querySelector('[data-conversation-id="a:1"]')).not.toBeNull();

	await fireEvent.click(
		screen.getByRole("button", { name: "Hidden conversations" }),
	);
	const dialog = await screen.findByRole("dialog", {
		name: "Hidden conversations",
	});
	expect(
		within(dialog).getByText(
			/does not delete or mute them, or change their notification settings/,
		),
	).toBeTruthy();
	const unhide = within(dialog).getByRole("button", {
		name: "Show Someone a:0 in Inbox",
	});
	unhide.focus();
	await fireEvent.click(unhide);
	await waitFor(() =>
		expect(document.activeElement).toBe(
			screen.getByText("No hidden conversations.").parentElement,
		),
	);
	expect(grid.querySelector('[data-conversation-id="a:0"]')).not.toBeNull();
	expect(fakeConversations.entries).toHaveLength(2);
});

it("closes and removes an open hidden manager on account reset", async () => {
	fakeConversations.ourProfileId = 42;
	await setPreferences({
		hiddenInbox: {
			profileId: 42,
			entries: [{ id: "a:0", name: "Previous account only" }],
		},
	});
	await mountInbox({ count: 1 });
	await fireEvent.click(
		screen.getByRole("button", { name: "Hidden conversations" }),
	);
	const dialog = await screen.findByRole("dialog", {
		name: "Hidden conversations",
	});
	expect(within(dialog).getByText("Previous account only")).toBeTruthy();

	clearAccountCaches();

	await waitFor(() =>
		expect(
			screen.queryByRole("dialog", { name: "Hidden conversations" }),
		).toBeNull(),
	);
	expect(screen.queryByText("Previous account only")).toBeNull();
});

it.each(["ios", "android", "linux"] as const)(
	"describes its scope and searches only names and previews in visible Inbox rows on %s",
	async (platform) => {
		runningOn(platform);
		useWidth("phone");
		fakeConversations.ourProfileId = 42;
		await setPreferences({
			hiddenInbox: {
				profileId: 42,
				entries: [{ id: "hidden:0", name: "Private result" }],
			},
		});
		const matchingPreview = conversation("preview:0");
		matchingPreview.data.preview = {
			type: "text",
			text: "Meet at Café Olé",
		};
		fakeConversations.entries = [
			conversation("hidden:0"),
			matchingPreview,
			conversation("name:0"),
		];
		fakeConversations.nextPage = null;

		render(ConversationsList);
		const search = screen.getByRole("searchbox", {
			name: "Search conversations",
		});
		expect(search.getAttribute("aria-describedby")).toContain(
			"inbox-search-fields",
		);
		expect(
			screen.getByText(
				/conversation names, latest previews, and saved message text/,
			),
		).toBeTruthy();
		const grid = await screen.findByRole("grid", { name: "Inbox" });
		await fireEvent.input(search, { target: { value: "cafe ole" } });
		expect(
			grid.querySelector('[data-conversation-id="preview:0"]'),
		).not.toBeNull();
		expect(
			grid.querySelector('[data-conversation-id="name:0"]'),
		).toBeNull();

		await fireEvent.input(search, { target: { value: "someone name" } });
		expect(
			grid.querySelector('[data-conversation-id="name:0"]'),
		).not.toBeNull();

		await fireEvent.input(search, { target: { value: "someone hidden" } });
		expect(grid.querySelectorAll("[data-conversation-id]")).toHaveLength(0);
		expect(
			screen.getByText("No matching conversations in this inbox view."),
		).toBeTruthy();
		expect(
			screen.queryByRole("button", { name: "Hidden conversations" }),
		).toBeNull();

		clearAccountCaches();
		await waitFor(() =>
			expect((search as HTMLInputElement).value).toBe(""),
		);
	},
);

it("labels an Inbox row found only in saved messages", async () => {
	runningOn("ios");
	useWidth("phone");
	fakeConversations.ourProfileId = 42;
	const saved = conversation("saved:0");
	saved.data.preview = { type: "text", text: "Latest preview" };
	const named = conversation("name:0");
	fakeConversations.entries = [saved, named];
	fakeConversations.nextPage = null;

	render(ConversationsList);
	const search = screen.getByRole("searchbox", {
		name: "Search conversations",
	});
	await fireEvent.input(search, { target: { value: "orchid" } });
	const row = await waitFor(() => {
		const found = document.querySelector(
			'[data-conversation-id="saved:0"]',
		);
		expect(found).not.toBeNull();
		return found!;
	});
	expect(within(row as HTMLElement).getByText("Saved message")).toBeTruthy();
	expect(
		document.querySelector('[data-conversation-id="name:0"]'),
	).toBeNull();

	await fireEvent.input(search, { target: { value: "someone name" } });
	await waitFor(() =>
		expect(
			document.querySelector('[data-conversation-id="name:0"]'),
		).not.toBeNull(),
	);
	expect(screen.queryByText("Saved message")).toBeNull();
});
