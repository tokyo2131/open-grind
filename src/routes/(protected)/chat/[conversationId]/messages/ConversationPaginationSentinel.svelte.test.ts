// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({
	state: null as unknown,
	handle: undefined as (() => unknown) | undefined,
}));

vi.mock("../conversation-state.svelte", () => ({
	getConversationState: () => () => hooks.state,
}));
vi.mock("#lib/util/observe-intersection.ts", () => ({
	observeIntersection: (
		_node: HTMLElement,
		{ handle }: { handle?: () => unknown },
	) => {
		hooks.handle = handle;
		return { destroy: () => {} };
	},
}));

import ConversationPaginationSentinel from "./ConversationPaginationSentinel.svelte";

// jsdom has no layout, so each message carries its own top in a data
// attribute and the scroller is pinned to the top of the viewport.
function rect(top: number, height = 80): DOMRect {
	return {
		top,
		bottom: top + height,
		left: 0,
		right: 300,
		width: 300,
		height,
		x: 0,
		y: top,
		toJSON: () => ({}),
	} as DOMRect;
}

function message(top: number): HTMLElement {
	const el = document.createElement("div");
	el.dataset.slot = "message";
	el.dataset.top = String(top);
	el.getBoundingClientRect = () => rect(Number(el.dataset.top));
	return el;
}

function scrollerWith(tops: number[]) {
	const scroller = document.createElement("div");
	scroller.getBoundingClientRect = () => rect(0, 600);
	for (const top of tops) scroller.append(message(top));
	const scrollBy = vi.fn();
	scroller.scrollBy = scrollBy as typeof scroller.scrollBy;
	document.body.append(scroller);
	return { scroller, scrollBy };
}

function olderPageOf({
	scroller,
	height,
}: {
	scroller: HTMLElement;
	height: number;
}) {
	return () => {
		for (const el of scroller.querySelectorAll<HTMLElement>(
			'[data-slot="message"]',
		))
			el.dataset.top = String(Number(el.dataset.top) + height);
		scroller.prepend(message(-height));
	};
}

afterEach(() => {
	cleanup();
	document.body.innerHTML = "";
	hooks.handle = undefined;
});

describe("loading older messages", () => {
	it("keeps the message the reader is looking at in place", async () => {
		const { scroller, scrollBy } = scrollerWith([-120, -40, 40, 120]);
		const insert = olderPageOf({ scroller, height: 480 });
		const loadMore = vi.fn(
			async ({ commit }: { commit: (apply: () => void) => void }) =>
				commit(insert),
		);
		hooks.state = { loadingMore: false, pageKey: "p2", loadMore };
		render(ConversationPaginationSentinel, {
			props: { container: scroller },
		});
		await hooks.handle?.();
		expect(loadMore).toHaveBeenCalledOnce();
		// the first message whose bottom is below the scroller top was at
		// -40, and the page above pushed it down by 480
		expect(scrollBy).toHaveBeenCalledWith({
			top: 480,
			behavior: "instant",
		});
	});

	it("leaves the scroll alone when nothing above moved", async () => {
		const { scroller, scrollBy } = scrollerWith([10, 90]);
		hooks.state = {
			loadingMore: false,
			pageKey: "p2",
			loadMore: async ({
				commit,
			}: {
				commit: (apply: () => void) => void;
			}) => commit(() => {}),
		};
		render(ConversationPaginationSentinel, {
			props: { container: scroller },
		});
		await hooks.handle?.();
		expect(scrollBy).not.toHaveBeenCalled();
	});

	it("asks for nothing while a page is already loading", async () => {
		const { scroller } = scrollerWith([10]);
		const loadMore = vi.fn();
		hooks.state = { loadingMore: true, pageKey: "p2", loadMore };
		render(ConversationPaginationSentinel, {
			props: { container: scroller },
		});
		await hooks.handle?.();
		expect(loadMore).not.toHaveBeenCalled();
	});

	it("stops watching once the oldest message has loaded", () => {
		const { scroller } = scrollerWith([10]);
		hooks.state = { loadingMore: false, pageKey: null, loadMore: vi.fn() };
		render(ConversationPaginationSentinel, {
			props: { container: scroller },
		});
		expect(hooks.handle).toBeUndefined();
	});
});
