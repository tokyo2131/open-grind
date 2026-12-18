/**
 * In-conversation history search. Grindr exposes no server-side message
 * search, so this searches the Text messages already loaded on the device
 * (and older pages as the user scrolls). Matching is case- and
 * accent-insensitive.
 */

export type SearchableMessage = {
	readonly messageId: string;
	readonly type: string;
	readonly body?: unknown;
	readonly unsent?: boolean;
	readonly status?: string;
};

export function normaliseForSearch(value: string): string {
	return value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLocaleLowerCase()
		.trim();
}

function textOf(message: SearchableMessage): string | null {
	if (
		message.type !== "Text" ||
		message.unsent ||
		(message.status !== undefined && message.status !== "sent")
	)
		return null;
	const body = message.body as { text?: unknown } | null | undefined;
	return typeof body?.text === "string" ? body.text : null;
}

/** Ids of Text messages containing `query`, in the order given (newest first). */
export function findTextMatches(
	messages: readonly SearchableMessage[],
	query: string,
): string[] {
	const needle = normaliseForSearch(query);
	if (needle === "") return [];
	// A removal wins over a stale copy from another page.
	const removed = new Set(
		messages
			.filter((message) => message.unsent)
			.map((message) => message.messageId),
	);
	const ids = new Set<string>();
	for (const message of messages) {
		if (removed.has(message.messageId)) continue;
		const text = textOf(message);
		if (text !== null && normaliseForSearch(text).includes(needle))
			ids.add(message.messageId);
	}
	return Array.from(ids);
}

/**
 * Stepping state over matches. Index 0 is the newest match; "previous"
 * walks back in time (older), "next" forward (newer). Keeps the current
 * match selected when the match list changes (e.g. older pages load).
 */
export class HistorySearchCursor {
	matches: string[] = [];
	index = -1;

	get current(): string | null {
		return this.index >= 0 ? (this.matches[this.index] ?? null) : null;
	}

	update(matches: string[], reset = false): void {
		const current = reset ? null : this.current;
		this.matches = matches;
		if (matches.length === 0) this.index = -1;
		else if (current !== null && matches.includes(current))
			this.index = matches.indexOf(current);
		else this.index = 0;
	}

	/** Step to an older match; wraps to the newest. */
	older(): string | null {
		if (this.matches.length === 0) return null;
		this.index = (this.index + 1) % this.matches.length;
		return this.current;
	}

	/** Step to a newer match; wraps to the oldest. */
	newer(): string | null {
		if (this.matches.length === 0) return null;
		this.index =
			(this.index - 1 + this.matches.length) % this.matches.length;
		return this.current;
	}
}
