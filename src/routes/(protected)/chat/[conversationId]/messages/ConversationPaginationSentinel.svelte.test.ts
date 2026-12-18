// @vitest-environment jsdom

import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted((): { state: unknown; handle?: () => unknown } => ({
	state: null,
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
	};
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
			({ commit }: { commit: (apply: () => void) => void }) => {
				commit(insert);
				return Promise.resolve();
			},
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
			loadMore: ({ commit }: { commit: (apply: () => void) => void }) => {
				commit(() => {});
				return Promise.resolve();
			},
		};
		render(ConversationPaginationSentinel, {
			props: { container: scroller },
		});
		await hooks.handle?.();
		expect(scrollBy).not.toHaveBeenCalled();
	});

	it("only reports an explicit load when the cursor progresses", async () => {
		const { scroller } = scrollerWith([10]);
		const state = {
			loadingMore: false,
			pageKey: "p2" as string | null,
			loadMore: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
		};
		hooks.state = state;
		const { component } = render(ConversationPaginationSentinel, {
			props: { container: scroller },
		});
		await expect(component.loadMore()).resolves.toBe(false);

		state.loadMore.mockImplementationOnce(() => {
			state.pageKey = null;
			return Promise.resolve();
		});
		await expect(component.loadMore()).resolves.toBe(true);
		await expect(component.loadMore()).resolves.toBe(false);
		expect(state.loadMore).toHaveBeenCalledTimes(2);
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

describe("the older-message control", () => {
	it("portals manual paging into the header without adding a scroller tab stop", async () => {
		const { scroller } = scrollerWith([10]);
		const header = document.createElement("nav");
		document.body.append(header);
		hooks.state = { loadingMore: false, pageKey: "p2", loadMore: vi.fn() };
		const { container } = render(ConversationPaginationSentinel, {
			props: { container: scroller, manualTarget: header },
		});
		const button = await within(header).findByRole("button", {
			name: "Load older messages",
		});
		expect(button.tabIndex).toBe(0);
		expect(within(container).queryByRole("button")).toBeNull();
	});

	it("loads a page through a focusable button and keeps its message anchor", async () => {
		const { scroller, scrollBy } = scrollerWith([-40, 40]);
		const insert = olderPageOf({ scroller, height: 180 });
		const state = {
			loadingMore: false,
			pageKey: "p2",
			loadMore: vi.fn(
				({ commit }: { commit: (apply: () => void) => void }) => {
					commit(() => {
						state.pageKey = "p3";
						insert();
					});
					return Promise.resolve();
				},
			),
		};
		hooks.state = state;
		render(ConversationPaginationSentinel, {
			props: { container: scroller },
		});
		const button = screen.getByRole("button", {
			name: "Load older messages",
		});
		button.focus();
		await fireEvent.click(button);
		expect(state.loadMore).toHaveBeenCalledOnce();
		expect(document.activeElement).toBe(button);
		expect(scrollBy).toHaveBeenCalledWith({
			top: 180,
			behavior: "instant",
		});
		await screen.findByText("Older messages loaded.");
	});

	it("does not start another request while automatic paging is active", async () => {
		const { scroller } = scrollerWith([10]);
		const loadMore = vi.fn();
		hooks.state = { loadingMore: true, pageKey: "p2", loadMore };
		render(ConversationPaginationSentinel, {
			props: { container: scroller },
		});
		const button = screen.getByRole("button", {
			name: "Load older messages",
		});
		expect(button.getAttribute("aria-disabled")).toBe("true");
		expect(button.getAttribute("aria-busy")).toBe("true");
		await fireEvent.click(button);
		expect(loadMore).not.toHaveBeenCalled();
	});

	it("makes a manual failure available for explicit retry", async () => {
		const { scroller } = scrollerWith([10]);
		const loadMore = vi.fn().mockResolvedValue(undefined);
		hooks.state = { loadingMore: false, pageKey: "p2", loadMore };
		render(ConversationPaginationSentinel, {
			props: { container: scroller },
		});
		await fireEvent.click(
			screen.getByRole("button", { name: "Load older messages" }),
		);
		await screen.findByText("No older messages loaded. Try again.");
		await fireEvent.click(
			screen.getByRole("button", { name: "Load older messages" }),
		);
		expect(loadMore).toHaveBeenCalledTimes(2);
	});
});
