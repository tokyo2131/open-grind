// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	closeScreenLanding,
	openScreenLanding,
} from "#lib/components/navigation/stack/screen-root.ts";
import { runningOn } from "#lib/test/platform.ts";
import type { OptimisticMessage } from "../merge-messages";
import ConversationMessages from "./ConversationMessages.svelte";

interface FakeConversationState {
	conversationId: string;
	ourProfileId: number;
	messages: OptimisticMessage[];
	loading: boolean;
	refreshing: boolean;
	error: Error | null;
}

const box = vi.hoisted<{ current: unknown }>(() => ({ current: null }));

vi.mock("../conversation-state.svelte", () => ({
	getConversationState: () => () => box.current,
}));

vi.mock("#lib/platform/keyboard-drag-dismiss.ts", () => ({
	keyboardDragDismiss: () => {},
}));

vi.mock("./MessagesList.svelte", () => ({ default: () => ({}) }));
vi.mock("./MessagesListSkeleton.svelte", () => ({ default: () => ({}) }));
vi.mock("./ConversationError.svelte", () => ({ default: () => ({}) }));
vi.mock("./ConversationPaginationSentinel.svelte", () => ({
	default: () => ({}),
}));
vi.mock("#lib/components/feedback/DataRefreshControl.svelte", () => ({
	default: () => ({ scrollToRest: () => {} }),
}));

beforeEach(() => {
	runningOn("android");
});

const OUR_PROFILE_ID = 1;
const PEER_PROFILE_ID = 7;

let nextMessageNumber = 0;

function message({
	senderId = PEER_PROFILE_ID,
	timestamp,
}: {
	senderId?: number;
	timestamp: number;
}): OptimisticMessage {
	return {
		messageId: `m${nextMessageNumber++}`,
		conversationId: "a:1",
		senderId,
		timestamp,
		type: "Text",
		body: { text: "hi" },
		reactions: [],
		unsent: false,
		status: "sent",
	} as unknown as OptimisticMessage;
}

async function mountConversation({
	messages,
}: {
	messages: OptimisticMessage[];
}) {
	const state: FakeConversationState = $state({
		conversationId: "a:1",
		ourProfileId: OUR_PROFILE_ID,
		messages,
		loading: false,
		refreshing: false,
		error: null,
	});
	box.current = state;
	const { container, rerender } = render(ConversationMessages, {
		props: { composerHeight: 0, lockHintShowing: false },
	});
	const scroller = container.querySelector(
		'[data-slot="messages-scroller"]',
	) as HTMLElement;
	// the initial scroll-to-rest resolves a tick after load
	await tick();
	await tick();
	return {
		state,
		container,
		scroller,
		async scrollAwayFromFloor() {
			Object.defineProperty(scroller, "scrollHeight", {
				value: 1000,
				configurable: true,
			});
			Object.defineProperty(scroller, "clientHeight", {
				value: 400,
				configurable: true,
			});
			scroller.scrollTop = 100;
			scroller.dispatchEvent(new Event("scroll"));
			await tick();
		},
		async scrollToFloor() {
			scroller.scrollTop = 600;
			scroller.dispatchEvent(new Event("scroll"));
			scroller.dispatchEvent(new Event("scrollend"));
			await tick();
		},
		async resizeComposer(composerHeight: number) {
			await rerender({ composerHeight });
			await tick();
		},
		async showLockHint(lockHintShowing: boolean) {
			await rerender({ lockHintShowing });
			await tick();
		},
		scrollDownButton: () =>
			container.querySelector('[aria-label="Scroll to newest messages"]'),
		badge: () => container.querySelector('[data-slot="badge"]'),
	};
}

type Layout = { scrollHeight: number; clientHeight: number; trueFloor: number };

function layOutLikeAnEngine(scroller: HTMLElement) {
	const layout: Layout = { scrollHeight: 0, clientHeight: 0, trueFloor: 0 };
	let scrollTop = 0;
	Object.defineProperties(scroller, {
		scrollHeight: { get: () => layout.scrollHeight, configurable: true },
		clientHeight: { get: () => layout.clientHeight, configurable: true },
		scrollTop: {
			get: () => scrollTop,
			set: (top: number) => {
				scrollTop = Math.min(Math.max(0, top), layout.trueFloor);
			},
			configurable: true,
		},
	});
	return (next: Layout) => {
		Object.assign(layout, next);
		scrollTop = Math.min(scrollTop, layout.trueFloor);
	};
}

describe("the new-messages badge", () => {
	afterEach(cleanup);

	it("stays empty when a merge re-times messages that were already seen", async () => {
		const conversation = await mountConversation({
			messages: [
				message({ timestamp: 2000 }),
				message({ timestamp: 1000 }),
			],
		});

		await conversation.scrollAwayFromFloor();
		expect(conversation.scrollDownButton()).not.toBeNull();
		expect(conversation.badge()).toBeNull();

		const [newest, ...rest] = conversation.state.messages;
		conversation.state.messages = [
			{ ...newest, timestamp: 9000 } as OptimisticMessage,
			...rest,
		];
		await tick();

		expect(conversation.badge()).toBeNull();
	});

	it("counts only the peer's genuinely new messages", async () => {
		const conversation = await mountConversation({
			messages: [message({ timestamp: 2000 })],
		});

		await conversation.scrollAwayFromFloor();
		conversation.state.messages = [
			message({ timestamp: 3000 }),
			...conversation.state.messages,
		];
		await tick();
		expect(conversation.badge()?.textContent?.trim()).toBe("1");

		conversation.state.messages = [
			message({ senderId: OUR_PROFILE_ID, timestamp: 4000 }),
			...conversation.state.messages,
		];
		await tick();
		expect(conversation.badge()?.textContent?.trim()).toBe("1");
	});

	it("keeps paginated-in history out of the count", async () => {
		const conversation = await mountConversation({
			messages: [message({ timestamp: 5000 })],
		});

		await conversation.scrollAwayFromFloor();
		conversation.state.messages = [
			...conversation.state.messages,
			message({ timestamp: 400 }),
			message({ timestamp: 300 }),
		];
		await tick();

		expect(conversation.scrollDownButton()).not.toBeNull();
		expect(conversation.badge()).toBeNull();
	});

	it("clears at the floor and stays clear on the next scroll away", async () => {
		const conversation = await mountConversation({
			messages: [message({ timestamp: 2000 })],
		});

		await conversation.scrollAwayFromFloor();
		conversation.state.messages = [
			message({ timestamp: 3000 }),
			...conversation.state.messages,
		];
		await tick();
		expect(conversation.badge()?.textContent?.trim()).toBe("1");

		await conversation.scrollToFloor();
		await conversation.scrollAwayFromFloor();

		expect(conversation.scrollDownButton()).not.toBeNull();
		expect(conversation.badge()).toBeNull();
	});

	it("shows nothing when a conversation switch is followed straight by a scroll up", async () => {
		const conversation = await mountConversation({
			messages: [
				message({ timestamp: 2000 }),
				message({ timestamp: 1000 }),
			],
		});

		conversation.state.conversationId = "b:2";
		conversation.state.messages = [
			message({ timestamp: 8000 }),
			message({ timestamp: 7000 }),
			message({ timestamp: 6000 }),
		];
		await tick();
		await tick();

		await conversation.scrollAwayFromFloor();

		expect(conversation.scrollDownButton()).not.toBeNull();
		expect(conversation.badge()).toBeNull();
	});
});

describe("the button that scrolls to the newest message", () => {
	afterEach(cleanup);

	it("steps aside for the lock hint of a voice message", async () => {
		const screen = await mountConversation({
			messages: [message({ timestamp: 1000 })],
		});
		await screen.scrollAwayFromFloor();
		expect(screen.scrollDownButton()).not.toBeNull();

		await screen.showLockHint(true);
		await vi.waitFor(() => expect(screen.scrollDownButton()).toBeNull());
		await screen.showLockHint(false);

		expect(screen.scrollDownButton()).not.toBeNull();
	});

	it("stays away at the newest message while the hint comes and goes", async () => {
		const screen = await mountConversation({
			messages: [message({ timestamp: 1000 })],
		});

		await screen.showLockHint(true);
		await screen.showLockHint(false);

		expect(screen.scrollDownButton()).toBeNull();
	});
});

describe("holding the floor through a composer resize", () => {
	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
	});

	async function readerRestsAt({
		scrollTop,
		trueFloor,
	}: {
		scrollTop: number;
		trueFloor: number;
	}) {
		const conversation = await mountConversation({
			messages: [message({ timestamp: 2000 })],
		});
		const layOut = layOutLikeAnEngine(conversation.scroller);
		layOut({ scrollHeight: 1000, clientHeight: 400, trueFloor });
		conversation.scroller.scrollTop = scrollTop;
		conversation.scroller.dispatchEvent(new Event("scroll"));
		conversation.scroller.dispatchEvent(new Event("scrollend"));
		await tick();
		return { conversation, layOut };
	}

	it("puts a reader resting within rounding of the floor back on the true floor", async () => {
		vi.stubGlobal("devicePixelRatio", 1.25);
		const { conversation, layOut } = await readerRestsAt({
			scrollTop: 599,
			trueFloor: 599,
		});

		layOut({ scrollHeight: 1000, clientHeight: 380, trueFloor: 619.6 });
		await conversation.resizeComposer(20);

		expect(conversation.scroller.scrollTop).toBe(619.6);
	});

	it("keeps a reader resting a few pixels above the floor that far above it", async () => {
		vi.stubGlobal("devicePixelRatio", 1.25);
		const { conversation, layOut } = await readerRestsAt({
			scrollTop: 594,
			trueFloor: 599.6,
		});

		layOut({ scrollHeight: 1000, clientHeight: 380, trueFloor: 619.6 });
		await conversation.resizeComposer(20);

		expect(conversation.scroller.scrollTop).toBe(614);
	});
});

describe("keeping a reader's place through a composer resize", () => {
	afterEach(() => {
		cleanup();
	});

	it("keeps the messages above the composer where they were for a reader up in the history", async () => {
		const conversation = await mountConversation({
			messages: [message({ timestamp: 2000 })],
		});
		const layOut = layOutLikeAnEngine(conversation.scroller);
		layOut({ scrollHeight: 1000, clientHeight: 400, trueFloor: 600 });
		conversation.scroller.scrollTop = 100;
		conversation.scroller.dispatchEvent(new Event("scroll"));
		conversation.scroller.dispatchEvent(new Event("scrollend"));
		await tick();

		layOut({ scrollHeight: 1040, clientHeight: 400, trueFloor: 640 });
		await conversation.resizeComposer(40);
		expect(conversation.scroller.scrollTop).toBe(140);

		layOut({ scrollHeight: 1000, clientHeight: 400, trueFloor: 600 });
		await conversation.resizeComposer(0);
		expect(conversation.scroller.scrollTop).toBe(100);
	});
	it("keeps a desktop reader’s top offset while only the composer grows or shrinks", async () => {
		runningOn("macos");
		const conversation = await mountConversation({
			messages: [message({ timestamp: 2000 })],
		});
		const { scroller } = conversation;
		const layOut = layOutLikeAnEngine(scroller);
		layOut({ scrollHeight: 1000, clientHeight: 400, trueFloor: 600 });
		scroller.scrollTop = 100;
		scroller.dispatchEvent(new Event("scroll"));
		scroller.dispatchEvent(new Event("scrollend"));
		await tick();

		layOut({ scrollHeight: 1040, clientHeight: 400, trueFloor: 640 });
		await conversation.resizeComposer(40);
		expect(scroller.scrollTop).toBe(100);

		layOut({ scrollHeight: 1000, clientHeight: 400, trueFloor: 600 });
		await conversation.resizeComposer(0);
		expect(scroller.scrollTop).toBe(100);
	});
});

describe("landing back on a conversation", () => {
	afterEach(cleanup);

	it("holds the landing picture until the messages have loaded and come to rest", async () => {
		const state: FakeConversationState = $state({
			conversationId: "a:1",
			ourProfileId: OUR_PROFILE_ID,
			messages: [message({ timestamp: 1000 })],
			loading: true,
			refreshing: false,
			error: null,
		});
		box.current = state;
		const landing = openScreenLanding();
		render(ConversationMessages, {
			props: { composerHeight: 0, lockHintShowing: false },
		});
		closeScreenLanding(landing);
		const released = vi.fn();
		void landing.released().then(released);

		await tick();
		await tick();
		expect(released).not.toHaveBeenCalled();

		state.loading = false;
		await vi.waitFor(() => expect(released).toHaveBeenCalledOnce());
	});

	it("lets the landing go when the conversation closes before it loads", async () => {
		const state: FakeConversationState = $state({
			conversationId: "a:1",
			ourProfileId: OUR_PROFILE_ID,
			messages: [],
			loading: true,
			refreshing: false,
			error: null,
		});
		box.current = state;
		const landing = openScreenLanding();
		render(ConversationMessages, {
			props: { composerHeight: 0, lockHintShowing: false },
		});
		closeScreenLanding(landing);

		cleanup();

		await expect(landing.released()).resolves.toBeUndefined();
	});
});

describe("holding the newest message in view as content grows", () => {
	const observed = new Map<Element, () => void>();

	beforeEach(() => {
		observed.clear();
		vi.stubGlobal(
			"ResizeObserver",
			class {
				#callback: () => void;
				constructor(callback: () => void) {
					this.#callback = callback;
				}
				observe(target: Element) {
					observed.set(target, this.#callback);
				}
				unobserve() {}
				disconnect() {}
			},
		);
	});

	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
	});

	async function mountWithContentHeight() {
		const conversation = await mountConversation({
			messages: [message({ timestamp: 2000 })],
		});
		const body = conversation.container.querySelector(
			"[data-refresh-content]",
		) as HTMLElement;
		let height = 1000;
		Object.defineProperty(body, "offsetHeight", {
			get: () => height,
			configurable: true,
		});
		const layOut = layOutLikeAnEngine(conversation.scroller);
		layOut({ scrollHeight: 1000, clientHeight: 400, trueFloor: 600 });
		observed.get(body)?.();
		return {
			conversation,
			layOut,
			grow: (next: number) => {
				height = next;
				layOut({
					scrollHeight: next,
					clientHeight: 400,
					trueFloor: next - 400,
				});
				observed.get(body)?.();
			},
		};
	}

	it("keeps a reader at the floor on the floor when an image below loads", async () => {
		const { conversation, grow } = await mountWithContentHeight();
		await conversation.scrollToFloor();

		grow(1240);
		await tick();

		expect(conversation.scroller.scrollTop).toBe(840);
		expect(conversation.scrollDownButton()).toBeNull();
	});

	it("leaves a reader up in the history where they are", async () => {
		const { conversation, grow } = await mountWithContentHeight();
		conversation.scroller.scrollTop = 100;
		conversation.scroller.dispatchEvent(new Event("scroll"));
		conversation.scroller.dispatchEvent(new Event("scrollend"));
		await tick();

		grow(1240);
		await tick();

		expect(conversation.scroller.scrollTop).toBe(100);
	});

	it("does not count its own correction as the reader scrolling away", async () => {
		const { conversation, grow } = await mountWithContentHeight();
		await conversation.scrollToFloor();

		grow(1240);
		conversation.scroller.dispatchEvent(new Event("scroll"));
		await tick();
		grow(1300);
		await tick();

		expect(conversation.scroller.scrollTop).toBe(900);
	});
});

describe("keeping the reader's place as the keyboard resizes the scroller", () => {
	const observed = new Map<Element, () => void>();

	beforeEach(() => {
		observed.clear();
		vi.stubGlobal(
			"ResizeObserver",
			class {
				#callback: () => void;
				constructor(callback: () => void) {
					this.#callback = callback;
				}
				observe(target: Element) {
					observed.set(target, this.#callback);
				}
				unobserve() {}
				disconnect() {}
			},
		);
	});

	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
	});

	async function mountWithKeyboard() {
		const conversation = await mountConversation({
			messages: [message({ timestamp: 2000 })],
		});
		const scroller = conversation.scroller;
		let height = 700;
		Object.defineProperty(scroller, "offsetHeight", {
			get: () => height,
			configurable: true,
		});
		Object.defineProperty(scroller, "offsetWidth", {
			get: () => 390,
			configurable: true,
		});
		const layOut = layOutLikeAnEngine(scroller);
		layOut({ scrollHeight: 2000, clientHeight: 700, trueFloor: 1300 });
		observed.get(scroller)?.();
		return {
			conversation,
			resizeTo: async (next: number, composerHeight?: number) => {
				height = next;
				layOut({
					scrollHeight: 2000,
					clientHeight: next,
					trueFloor: 2000 - next,
				});
				if (composerHeight !== undefined)
					await conversation.resizeComposer(composerHeight);
				observed.get(scroller)?.();
				await tick();
			},
		};
	}

	it.each(["android", "ios"] as const)(
		"keeps a %s reader at the newest message when the keyboard opens and closes",
		async (platform) => {
			runningOn(platform);
			const { conversation, resizeTo } = await mountWithKeyboard();
			conversation.scroller.scrollTop = 1300;
			conversation.scroller.dispatchEvent(new Event("scroll"));
			conversation.scroller.dispatchEvent(new Event("scrollend"));
			await tick();

			await resizeTo(400);
			expect(conversation.scroller.scrollTop).toBe(1600);
			await resizeTo(700);
			expect(conversation.scroller.scrollTop).toBe(1300);
		},
	);

	it("keeps the messages at the bottom edge in place for a reader up in the history", async () => {
		const { conversation, resizeTo } = await mountWithKeyboard();
		conversation.scroller.scrollTop = 500;
		conversation.scroller.dispatchEvent(new Event("scroll"));
		conversation.scroller.dispatchEvent(new Event("scrollend"));
		await tick();

		await resizeTo(400);
		expect(conversation.scroller.scrollTop).toBe(800);
		await resizeTo(700);
		expect(conversation.scroller.scrollTop).toBe(500);
	});

	it.each(["android", "ios"] as const)(
		"holds the same bottom visible message when the %s keyboard and composer resize together",
		async (platform) => {
			runningOn(platform);
			const { conversation, resizeTo } = await mountWithKeyboard();
			const { scroller } = conversation;
			scroller.scrollTop = 500;
			scroller.dispatchEvent(new Event("scroll"));
			scroller.dispatchEvent(new Event("scrollend"));
			await tick();

			await resizeTo(400, 40);
			expect(scroller.scrollTop + scroller.clientHeight - 40).toBe(1200);
			await resizeTo(700, 0);
			expect(scroller.scrollTop).toBe(500);
		},
	);
});
