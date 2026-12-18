import { getContext, setContext, tick } from "svelte";

/** How many older pages a jump will fetch while hunting for its target. */
export const JUMP_MAX_PAGES = 5;

export type JumpSource = {
	readonly pageKey: string | null;
	loadMore(): Promise<void>;
};

export function messageElement(
	root: ParentNode,
	messageId: string,
): HTMLElement | null {
	return root.querySelector<HTMLElement>(
		`[data-message-id="${CSS.escape(messageId)}"]`,
	);
}

/**
 * Bring a message into view and give it focus, loading up to `maxPages`
 * older pages when it is not on screen yet. Resolves to whether it was found.
 */
export async function jumpToMessage({
	messageId,
	root,
	source,
	maxPages = JUMP_MAX_PAGES,
	settle = tick,
	focus = true,
	signal,
	accept = () => true,
}: {
	messageId: string;
	root: ParentNode;
	source: JumpSource;
	settle?: () => Promise<void>;
} & MessageJumpOptions): Promise<boolean> {
	if (signal?.aborted) return false;
	let target = messageElement(root, messageId);
	for (let page = 0; target === null && page < maxPages; page++) {
		const before = source.pageKey;
		if (before === null) break;
		await source.loadMore();
		if (signal?.aborted) return false;
		await settle();
		if (signal?.aborted) return false;
		target = messageElement(root, messageId);
		// A failed load leaves the page key where it was; stop instead of retrying.
		if (target === null && source.pageKey === before) break;
	}
	if (target === null || !accept()) return false;
	const reduce =
		typeof matchMedia === "function" &&
		matchMedia("(prefers-reduced-motion: reduce)").matches;
	target.scrollIntoView?.({
		block: "center",
		behavior: reduce ? "auto" : "smooth",
	});
	if (!focus) return true;
	const focusTarget =
		target.querySelector<HTMLElement>('[role="article"]') ?? target;
	if (focusTarget.tabIndex < 0 && !focusTarget.hasAttribute("tabindex")) {
		focusTarget.setAttribute("tabindex", "-1");
	}
	focusTarget.focus({ preventScroll: true });
	return true;
}

export const MESSAGE_JUMP_KEY = Symbol("message-jump");

export type MessageJumpOptions = {
	focus?: boolean;
	signal?: AbortSignal;
	maxPages?: number;
	accept?: () => boolean;
};
export type MessageJump = (
	messageId: string,
	options?: MessageJumpOptions,
) => Promise<boolean>;

export const MESSAGE_JUMP_SLOT_KEY = Symbol("message-jump-slot");

/**
 * A holder an ancestor (the conversation screen) provides so siblings of
 * the message list, such as the nav bar's history search, can reach the
 * list's jump once it mounts.
 */
export type MessageJumpSlot = { jump: MessageJump | null };

export function provideMessageJumpSlot(): MessageJumpSlot {
	const slot: MessageJumpSlot = { jump: null };
	setContext(MESSAGE_JUMP_SLOT_KEY, slot);
	return slot;
}

export function setMessageJump(jump: MessageJump): void {
	setContext(MESSAGE_JUMP_KEY, jump);
	const slot = getContext<MessageJumpSlot | undefined>(MESSAGE_JUMP_SLOT_KEY);
	if (slot) slot.jump = jump;
}

/** Undefined outside a conversation (e.g. composer reply preview, tests). */
export function getMessageJump(): MessageJump | undefined {
	const direct = getContext<MessageJump | undefined>(MESSAGE_JUMP_KEY);
	if (direct) return direct;
	const slot = getContext<MessageJumpSlot | undefined>(MESSAGE_JUMP_SLOT_KEY);
	if (!slot) return undefined;
	return (...args) => slot.jump?.(...args) ?? Promise.resolve(false);
}
