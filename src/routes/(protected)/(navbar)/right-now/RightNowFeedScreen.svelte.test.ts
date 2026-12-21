// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetPlatform, runningOn } from "#lib/test/platform.ts";

const { scrollToTop, feedList, postControls } = vi.hoisted(() => ({
	scrollToTop: {
		props: null as {
			text?: string;
			onjump?: (jump: { keyboardFocused: boolean }) => void;
		} | null,
	},
	feedList: { focusFirstPost: vi.fn() },
	postControls: { props: null as { sheetOpen: boolean } | null },
}));

class FakeFeedState {
	hasNewPosts = $state(false);
	loading = false;
	refreshing = false;
	error = null;
	entries = $state.raw<unknown[]>([]);
	filters = {};
	scrollY = 0;
	refresh = vi.fn(() => Promise.resolve());
	followScroll = vi.fn();
	attachView = () => () => {};
	followLocation = () => {};
	onStartOver = () => () => {};
}

const fakeOwnPost = {
	post: null,
	loading: false,
	pendingModeration: false,
	status: "none",
	freePostsLeft: 1,
	followLocation: () => {},
};

let fakeFeed = new FakeFeedState();

vi.mock("./right-now-feed-state.svelte", () => ({
	getRightNowFeedState: () => fakeFeed,
}));
vi.mock("./right-now-post-state.svelte", () => ({
	getRightNowPostState: () => fakeOwnPost,
}));
vi.mock("#lib/components/shared/ScrollToTopButton.svelte", () => ({
	default: (_anchor: unknown, props: typeof scrollToTop.props) => {
		scrollToTop.props = props;
	},
}));
vi.mock("#lib/components/feedback/DataRefreshControl.svelte", () => ({
	default: () => {},
}));
vi.mock("#lib/components/filters/QuickFiltersBar.svelte", () => ({
	default: () => {},
}));
vi.mock("#lib/components/location-chooser/LocationChange.svelte", () => ({
	default: () => {},
}));
vi.mock("#lib/util/scroll-restore.svelte.ts", () => ({
	restoreScrollOnce: () => {},
}));
vi.mock("./top-bar/QuickFilters.svelte", () => ({ default: () => {} }));
vi.mock("./RightNowFeedList.svelte", () => ({ default: () => feedList }));
vi.mock("./post/RightNowPostControls.svelte", () => ({
	default: (_anchor: unknown, props: typeof postControls.props) => {
		postControls.props = props;
	},
}));

import RightNowFeedScreen from "./RightNowFeedScreen.svelte";

function mountScreen() {
	return render(RightNowFeedScreen, {
		props: { ourProfileId: 1, geohash: "u33dbc" },
	});
}

function mountedScroller() {
	const { container } = mountScreen();
	const scroller = container.querySelector<HTMLElement>(
		'[data-slot="right-now-scroller"]',
	);
	if (!scroller) throw new Error("the feed scroller did not mount");
	return scroller;
}

function mountedScrollToTop() {
	mountScreen();
	if (!scrollToTop.props)
		throw new Error("the scroll-to-top button did not mount");
	return scrollToTop.props;
}

beforeEach(() => {
	runningOn("ios");
	fakeFeed = new FakeFeedState();
});

afterEach(() => {
	cleanup();
	resetPlatform();
	scrollToTop.props = null;
	postControls.props = null;
	feedList.focusFirstPost.mockReset();
});

describe("the Right Now feed screen", () => {
	it("leaves the scroll-to-top button plain while no new posts are held back", () => {
		const button = mountedScrollToTop();

		expect(button.text).toBeUndefined();

		button.onjump?.({ keyboardFocused: false });

		expect(fakeFeed.refresh).not.toHaveBeenCalled();
		expect(feedList.focusFirstPost).not.toHaveBeenCalled();
	});

	it("labels the scroll-to-top button New posts while posts are held back and refreshes on its tap", () => {
		const button = mountedScrollToTop();

		fakeFeed.hasNewPosts = true;
		flushSync();

		expect(button.text).toBe("New posts");

		button.onjump?.({ keyboardFocused: false });

		expect(fakeFeed.refresh).toHaveBeenCalledOnce();
	});

	it("puts focus on the first post when Scroll to top is pressed from the keyboard", () => {
		const button = mountedScrollToTop();

		button.onjump?.({ keyboardFocused: true });

		expect(feedList.focusFirstPost).toHaveBeenCalledOnce();
	});

	it("puts focus on the first post once the new posts are in when New posts is pressed from the keyboard", async () => {
		const button = mountedScrollToTop();
		const refreshed = Promise.withResolvers<void>();
		fakeFeed.refresh.mockReturnValueOnce(refreshed.promise);
		fakeFeed.hasNewPosts = true;
		flushSync();

		button.onjump?.({ keyboardFocused: true });
		expect(feedList.focusFirstPost).not.toHaveBeenCalled();

		refreshed.resolve();
		await vi.waitFor(() => {
			expect(feedList.focusFirstPost).toHaveBeenCalledOnce();
		});
	});

	it("collapses the header on scroll down and restores it on scroll up", () => {
		const scroller = mountedScroller();
		Object.defineProperty(scroller, "scrollHeight", { value: 1600 });
		Object.defineProperty(scroller, "clientHeight", { value: 600 });
		const header = scroller
			.closest("main")
			?.querySelector('[data-slot="collapsing-feed-header"]');
		expect(header).not.toBeNull();
		scroller.scrollTop = 240;
		scroller.dispatchEvent(new Event("scroll"));
		flushSync();
		expect(header?.classList.contains("collapsed")).toBe(true);
		scroller.scrollTop = 200;
		scroller.dispatchEvent(new Event("scroll"));
		flushSync();
		expect(header?.classList.contains("collapsed")).toBe(false);
	});

	it("restores the header when a pinned sheet closed with the list already at the top", () => {
		const scroller = mountedScroller();
		Object.defineProperty(scroller, "scrollHeight", { value: 1600 });
		Object.defineProperty(scroller, "clientHeight", { value: 600 });
		const header = scroller
			.closest("main")
			?.querySelector('[data-slot="collapsing-feed-header"]');
		scroller.scrollTop = 240;
		scroller.dispatchEvent(new Event("scroll"));
		flushSync();
		expect(header?.classList.contains("collapsed")).toBe(true);

		const controls = postControls.props!;
		flushSync(() => (controls.sheetOpen = true));
		scroller.scrollTop = 0;
		scroller.dispatchEvent(new Event("scroll"));
		expect(header?.classList.contains("collapsed")).toBe(true);

		flushSync(() => (controls.sheetOpen = false));
		expect(header?.classList.contains("collapsed")).toBe(false);
		expect(scroller.scrollTop).toBe(0);
	});

	it("tells the feed how far the list is scrolled", () => {
		const scroller = mountedScroller();

		scroller.scrollTop = 400;
		scroller.dispatchEvent(new Event("scroll"));

		expect(fakeFeed.followScroll).toHaveBeenCalledExactlyOnceWith(400);
	});

	it.each([
		{
			list: "a list a few px from the top to the very top",
			from: 12,
			to: 0,
		},
		{
			list: "a list scrolled further down where it is",
			from: 400,
			to: 400,
		},
	])(
		"moves $list before new posts go in, so posts swapped in at the top are not pushed out of view above it",
		({ from, to }) => {
			const scroller = mountedScroller();
			scroller.scrollTop = from;

			fakeFeed.entries = [{}];
			flushSync();

			expect(scroller.scrollTop).toBe(to);
		},
	);

	it("keeps the iOS action shelf light: no solid backing band, still 44pt tall", () => {
		const { container } = mountScreen();
		const shelf = container.querySelector<HTMLElement>(
			'[data-slot="right-now-action-shelf"]',
		);
		expect(shelf).not.toBeNull();
		expect(shelf?.classList.contains("bg-background")).toBe(false);
		expect(shelf?.classList.contains("min-h-14")).toBe(false);
		expect(shelf?.classList.contains("min-h-12")).toBe(true);
	});

	it("lays the iOS action shelf out as one row: jump chip leading, post button trailing, never wrapping", () => {
		const { container } = mountScreen();
		const shelf = container.querySelector<HTMLElement>(
			'[data-slot="right-now-action-shelf"]',
		);
		expect(shelf?.classList.contains("flex-wrap")).toBe(false);
		expect(shelf?.classList.contains("flex-nowrap")).toBe(true);
		expect(shelf?.classList.contains("justify-between")).toBe(true);
		expect(shelf?.classList.contains("border-t")).toBe(true);
		expect(
			container.querySelector('[data-slot="right-now-top-fade"]'),
		).not.toBeNull();
		expect(
			container.querySelector('[data-slot="right-now-bottom-fade"]'),
		).not.toBeNull();
	});
});
