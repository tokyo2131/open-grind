import { SvelteSet } from "svelte/reactivity";

import {
	foldSearchText,
	matchesConversationSearch,
} from "#lib/chat/conversation-search.ts";
import { conversationHasOurReply } from "#lib/chat/inbox-replied.ts";
import { isInboxRequest } from "#lib/chat/inbox-requests.ts";
import { savedSearchHits } from "#lib/chat/inbox-saved-search.ts";
import type { ConversationsState } from "#lib/chat/conversations-state.svelte.ts";
import type { LocalHiddenInbox } from "#lib/chat/local-hidden-inbox.svelte.ts";

export class InboxListView {
	search = $state("");
	inboxView = $state<"chats" | "requests">("chats");
	savedHits = $state.raw<ReadonlySet<string>>(new SvelteSet());

	readonly #conversations: ConversationsState;
	readonly #hidden: LocalHiddenInbox;

	constructor(conversations: ConversationsState, hidden: LocalHiddenInbox) {
		this.#conversations = conversations;
		this.#hidden = hidden;
	}

	get hiddenIds() {
		return new SvelteSet(this.#hidden.entries.map(({ id }) => id));
	}

	get inboxEntries() {
		const hiddenIds = this.hiddenIds;
		return this.#conversations.entries.filter(
			({ data }) => !hiddenIds.has(data.conversationId),
		);
	}

	get tabEntries() {
		return this.inboxEntries.filter((entry) => {
			const request = isInboxRequest(
				entry,
				this.#conversations.ourProfileId,
				conversationHasOurReply(entry.data.conversationId),
			);
			return this.inboxView === "requests" ? request : !request;
		});
	}

	get searchText() {
		return foldSearchText(this.search);
	}

	get visibleEntries() {
		const searchText = this.searchText;
		if (!searchText) return this.tabEntries;
		return this.tabEntries.filter(
			({ data }) =>
				matchesConversationSearch(data, searchText) ||
				this.savedHits.has(data.conversationId),
		);
	}

	watchSavedSearch(): () => void {
		const query = this.searchText;
		const ids = this.tabEntries.map(({ data }) => data.conversationId);
		if (!query) {
			this.savedHits = new SvelteSet();
			return () => {};
		}
		let cancelled = false;
		void savedSearchHits({
			query,
			conversationIds: ids,
			cancelled: () => cancelled,
		})
			.then((hits) => {
				if (!cancelled) this.savedHits = hits;
			})
			.catch(() => {
				if (!cancelled) this.savedHits = new SvelteSet();
			});
		return () => {
			cancelled = true;
		};
	}
}
