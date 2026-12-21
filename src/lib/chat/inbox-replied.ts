import { SvelteSet } from "svelte/reactivity";

import { registerAccountCache } from "#lib/api/account-caches.ts";

const STORAGE_KEY = "open-grind.inbox-replied";

const replied = new SvelteSet<string>(readStored());

registerAccountCache({
	reset: () => {
		replied.clear();
		writeStored();
	},
});

function readStored(): string[] {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return [];
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed)
			? parsed.filter((id) => typeof id === "string")
			: [];
	} catch {
		return [];
	}
}

function writeStored(): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify([...replied]));
	} catch {
		// Private mode can refuse storage; the in-memory set still holds.
	}
}

export function conversationHasOurReply(conversationId: string): boolean {
	return replied.has(conversationId);
}

export function noteConversationReply(conversationId: string): void {
	if (replied.has(conversationId)) return;
	replied.add(conversationId);
	writeStored();
}
