// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Drafts } from "#lib/chat/drafts.svelte.ts";
import { resetPlatform, runningOn } from "#lib/test/platform.ts";
import type { Conversation } from "#lib/model/messaging/conversations.ts";

const { fakeConversations, scrollTopClasses } = vi.hoisted(() => ({
	scrollTopClasses: [] as unknown[],
	fakeConversations: {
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
vi.mock("#lib/haptics.ts", () => ({ playHaptic: () => {} }));
vi.mock("#lib/util/deleted-pages.ts", () => ({ leaveDeletedPages: () => {} }));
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
vi.mock("./mount-queue", () => ({
	MountQueue: class {
		add() {
			return { promote: () => {}, cancel: () => {} };
		}
		destroy() {}
	},
}));

import ConversationsList from "./ConversationsList.svelte";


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

beforeEach(() => {
	runningOn("linux");
	fakeConversations.drafts = new Drafts();
	fakeConversations.loading = false;
	fakeConversations.scrollY = 0;
	fakeConversations.entries = Array.from({ length: 30 }, (_, at) =>
		conversation(`a:${at}`),
	);
	vi.stubGlobal("IntersectionObserver", InertIntersectionObserver);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	resetPlatform();
});

function scroller(): HTMLElement {
	return document.querySelector(
		'[data-slot="conversations-scroller"]',
	) as HTMLElement;
}

describe("the Inbox scroll position", () => {
	it("is recorded as the reader scrolls", async () => {
		render(ConversationsList);
		await tick();
		scroller().scrollTop = 420;
		await fireEvent.scroll(scroller());
		expect(fakeConversations.scrollY).toBe(420);
	});

	it("is put back when the Inbox is shown again", async () => {
		const first = render(ConversationsList);
		await tick();
		scroller().scrollTop = 640;
		await fireEvent.scroll(scroller());
		first.unmount();

		render(ConversationsList);
		await tick();
		await tick();
		expect(scroller().scrollTop).toBe(640);
	});

	it("starts at the top on a first visit", async () => {
		render(ConversationsList);
		await tick();
		await tick();
		expect(scroller().scrollTop).toBe(0);
	});
});
