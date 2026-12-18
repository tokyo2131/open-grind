import {
	saveVerifiedThread,
	searchSavedThread,
} from "#lib/chat/recheck-saved-thread.ts";
import {
	retainSavedSearchScope,
	savedChatHistory,
	type SnapshotSource,
	type VerifiedSavedSearch,
} from "#lib/chat/saved-chat-history.ts";

export type SavedTextOperation =
	| "status"
	| "enable"
	| "erase"
	| "eraseThread"
	| "save"
	| "add"
	| "find"
	| "earlier";

type Result =
	| { kind: "status" | "enable" | "erase"; enabled: boolean }
	| { kind: "eraseThread" | "save" | "earlier"; done: boolean }
	| { kind: "find"; matched: VerifiedSavedSearch };

export async function performSavedTextOperation({
	kind,
	target,
	peerId,
	messages,
	allowed,
	hasConsent,
	query,
	loadEarlier,
}: {
	kind: SavedTextOperation;
	target: string;
	peerId: number;
	messages: () => readonly SnapshotSource[];
	allowed: () => boolean;
	hasConsent: () => boolean;
	query: () => string;
	loadEarlier: () => Promise<boolean>;
}): Promise<Result | undefined> {
	switch (kind) {
		case "status":
			return { kind, enabled: await savedChatHistory.consent() };
		case "enable":
		case "erase": {
			const enabled = kind === "enable";
			await savedChatHistory.setConsent(enabled);
			return { kind, enabled };
		}
		case "eraseThread":
			return {
				kind,
				done:
					(await savedChatHistory.eraseThread(target, allowed)) ===
					true,
			};
		case "earlier":
			return { kind, done: await loadEarlier() };
		case "save":
		case "add": {
			if (!hasConsent()) return;
			const done = await saveVerifiedThread({
				conversationId: target,
				peerId,
				messages,
				allowed: () => allowed() && hasConsent(),
				retainExisting: kind === "add",
			});
			return { kind: "save", done };
		}
		case "find": {
			const search = query();
			const stillSearching = () => allowed() && search === query();
			if (!search || !stillSearching() || !hasConsent()) return;
			const matched = await searchSavedThread({
				conversationId: target,
				peerId,
				messages,
				search,
				allowed: stillSearching,
			});
			if (matched === undefined || !stillSearching()) return;
			return {
				kind,
				matched: retainSavedSearchScope(matched, messages()),
			};
		}
	}
}
