// @vitest-environment jsdom

import {
	cleanup,
	fireEvent,
	render,
	waitFor,
	within,
} from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import { Drafts } from "#lib/chat/drafts.svelte.ts";
import { runningOn } from "#lib/test/platform.ts";
import { ComposerSheetsState } from "./composer-sheets-state.svelte";

const { conversations, composerSheets, conversationState, commandEffects } =
	vi.hoisted(() => ({
		conversations: {
			drafts: null as Drafts | null,
			entries: [
				{
					data: {
						conversationId: "a:1",
						muted: false,
						pinned: true,
						favorite: false,
					},
				},
			],
			setMuted: vi.fn(),
			setPinned: vi.fn(),
			deleteConversations: vi.fn(),
		},
		commandEffects: {
			goto: vi.fn(),
			block: vi.fn(),
			unblock: vi.fn(),
			addFavourite: vi.fn(),
			removeFavourite: vi.fn(),
			leaveDeleted: vi.fn(),
		},
		composerSheets: { current: null as ComposerSheetsState | null },
		conversationState: {
			conversationId: "a:1",
			ourProfileId: 100,
			profile: { profileId: 200 },
		},
	}));
const sonner = vi.hoisted(() => ({ toast: { error: vi.fn() } }));

vi.mock("$app/navigation", () => ({
	beforeNavigate: vi.fn(),
	goto: commandEffects.goto,
	onNavigate: vi.fn(),
}));
vi.mock("svelte-sonner", () => sonner);
vi.mock("#lib/api/browse/blocks.ts", async (original) => ({
	...(await original<typeof import("#lib/api/browse/blocks.ts")>()),
	blockUser: commandEffects.block,
	unblockUser: commandEffects.unblock,
}));
vi.mock("#lib/api/users/favorites.ts", async (original) => ({
	...(await original<typeof import("#lib/api/users/favorites.ts")>()),
	addFavoriteUser: commandEffects.addFavourite,
	removeFavoriteUser: commandEffects.removeFavourite,
}));
vi.mock("#lib/util/deleted-pages.ts", () => ({
	leaveDeletedPages: commandEffects.leaveDeleted,
}));
vi.mock("#lib/chat/conversations-context.svelte.ts", () => ({
	getConversations: () => conversations,
}));
vi.mock("./send-media/send-media-offer.svelte", () => ({
	getSendMediaOffer: () => ({ lend: () => {}, offer: async () => {} }),
}));
vi.mock("../conversation-state.svelte", () => ({
	getConversationState: () => () => conversationState,
}));
vi.mock("./composer-sheets-state.svelte", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("./composer-sheets-state.svelte")
	>()),
	getComposerSheets: () => composerSheets.current,
}));

vi.stubGlobal(
	"ResizeObserver",
	class {
		observe() {}
		unobserve() {}
		disconnect() {}
	},
);

class InstantAnimation {
	onfinish: (() => void) | null = null;
	constructor() {
		queueMicrotask(() => this.onfinish?.());
	}
	cancel() {}
}
Element.prototype.animate = () =>
	new InstantAnimation() as unknown as Animation;

import MessageComposer from "./MessageComposer.svelte";

const A = "a:1";

let drafts: Drafts;
let sheets: ComposerSheetsState;

beforeEach(() => {
	sheets = new ComposerSheetsState();
	composerSheets.current = sheets;
	runningOn("windows");
});

function renderComposer({
	conversationId = A,
	onSend = () => {},
	replyTo = null,
	onCancelReply = () => {},
}: {
	conversationId?: string;
	onSend?: (drafts: unknown) => void | Promise<void>;
	replyTo?: unknown;
	onCancelReply?: () => void;
} = {}) {
	const result = render(MessageComposer, {
		props: {
			conversationId,
			onSend,
			disabled: false,
			replyTo,
			onCancelReply,
		} as never,
	});
	return { ...result, textarea: result.container.querySelector("textarea")! };
}

function type(textarea: HTMLTextAreaElement, value: string) {
	return fireEvent.input(textarea, { target: { value } });
}

describe("chat command actions", () => {
	beforeEach(() => {
		drafts = new Drafts();
		conversations.drafts = drafts;
	});

	afterEach(cleanup);

	it.each([
		["/open", "/profile/200"],
		["/open 300", "/profile/300"],
		["/chat 300", "/chat/100:300"],
	] as const)(
		"opens the supported route for %s, not the send API",
		async (command, href) => {
			commandEffects.goto.mockClear();
			const send = vi.fn();
			const { container, textarea } = renderComposer({ onSend: send });
			await type(textarea, command);
			await fireEvent.submit(container.querySelector("form")!);
			expect(commandEffects.goto).toHaveBeenCalledExactlyOnceWith(href);
			expect(send).not.toHaveBeenCalled();
		},
	);

	it.each([
		["/mute", "setMuted", { conversationIds: [A], muted: true }],
		["/pin", "setPinned", { conversationIds: [A], pinned: false }],
	] as const)(
		"calls the existing Inbox action for %s",
		async (command, method, payload) => {
			conversations[method].mockClear();
			const send = vi.fn();
			const { container, textarea } = renderComposer({ onSend: send });
			await type(textarea, command);
			await fireEvent.submit(container.querySelector("form")!);
			expect(conversations[method]).toHaveBeenCalledExactlyOnceWith(
				payload,
			);
			expect(send).not.toHaveBeenCalled();
		},
	);

	it("stores a favourite through the existing action and displays the local ID without sending", async () => {
		commandEffects.addFavourite.mockClear();
		const send = vi.fn();
		const { container, textarea, getByText } = renderComposer({
			onSend: send,
		});
		await type(textarea, "/star");
		await fireEvent.submit(container.querySelector("form")!);
		await waitFor(() =>
			expect(commandEffects.addFavourite).toHaveBeenCalledExactlyOnceWith(
				{ profileId: 200 },
			),
		);
		await type(textarea, "/id");
		await fireEvent.submit(container.querySelector("form")!);
		expect(getByText("Profile ID: 200")).toBeTruthy();
		expect(send).not.toHaveBeenCalled();
	});

	it.each([
		["/block 300", "Block profile", "block", 300],
		["/unblock", "Unblock profile", "unblock", 200],
	] as const)(
		"requires confirmation for %s and uses the intended profile",
		async (text, button, effect, id) => {
			commandEffects[effect].mockClear();
			const send = vi.fn();
			const { container, textarea, findByRole } = renderComposer({
				onSend: send,
			});
			await type(textarea, text);
			await fireEvent.submit(container.querySelector("form")!);
			const alert = await findByRole("alertdialog");
			expect(
				within(alert).getByText(new RegExp(String(id))),
			).toBeTruthy();
			expect(commandEffects[effect]).not.toHaveBeenCalled();
			await fireEvent.click(
				within(alert).getByRole("button", { name: button }),
			);
			await waitFor(() =>
				expect(commandEffects[effect]).toHaveBeenCalledExactlyOnceWith({
					profileId: id,
				}),
			);
			expect(send).not.toHaveBeenCalled();
		},
	);

	it("never sends invalid reserved input or falls back to another block target", async () => {
		commandEffects.block.mockClear();
		const send = vi.fn();
		const { container, textarea, getByRole, queryByRole } = renderComposer({
			onSend: send,
		});
		await type(textarea, "/block 99999999999999999");
		await fireEvent.click(
			within(getByRole("group", { name: "Chat commands" })).getByRole(
				"button",
				{ name: "Block profile" },
			),
		);
		await fireEvent.submit(container.querySelector("form")!);
		expect(queryByRole("alertdialog")).toBeNull();
		expect(commandEffects.block).not.toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
	});

	it("cancels a pending delete after an account change without touching either account", async () => {
		conversations.deleteConversations.mockClear();
		const { container, textarea, findByRole } = renderComposer();
		await type(textarea, "/clear");
		await fireEvent.submit(container.querySelector("form")!);
		const confirm = within(await findByRole("alertdialog")).getByRole(
			"button",
			{ name: "Delete" },
		);
		expect(conversations.deleteConversations).not.toHaveBeenCalled();
		clearAccountCaches();
		await fireEvent.click(confirm);
		expect(conversations.deleteConversations).not.toHaveBeenCalled();
	});

	it.each([false, true])(
		"only leaves the deleted chat after confirmation and service success (%s)",
		async (accepted) => {
			commandEffects.leaveDeleted.mockClear();
			conversations.deleteConversations
				.mockReset()
				.mockResolvedValue(accepted ? [A] : []);
			const send = vi.fn();
			const { container, textarea, findByRole } = renderComposer({
				onSend: send,
			});
			await type(textarea, "/clear");
			await fireEvent.submit(container.querySelector("form")!);
			const confirm = within(await findByRole("alertdialog")).getByRole(
				"button",
				{ name: "Delete" },
			);
			expect(conversations.deleteConversations).not.toHaveBeenCalled();
			await fireEvent.click(confirm);
			await waitFor(() =>
				expect(
					conversations.deleteConversations,
				).toHaveBeenCalledExactlyOnceWith([A]),
			);
			expect(commandEffects.leaveDeleted).toHaveBeenCalledTimes(
				accepted ? 1 : 0,
			);
			expect(send).not.toHaveBeenCalled();
		},
	);
});
