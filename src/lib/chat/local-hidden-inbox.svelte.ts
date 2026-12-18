import {
	accountEpoch,
	isAccountEpochCurrent,
	registerAccountCache,
} from "#lib/api/account-caches.ts";
import { showErrorToast } from "#lib/api/error-toast.ts";
import {
	getPreferences,
	preferencesLoaded,
	preferencesSnapshot,
	updatePreferences,
} from "#lib/app-data/preferences.svelte.ts";
import { purgeSavedChats } from "#lib/chat/saved-chat-history.ts";
import { t } from "#lib/i18n/index.ts";
import {
	type HiddenConversation,
	updateHiddenConversations,
} from "#lib/model/messaging/hidden-inbox.ts";

export class LocalHiddenInbox {
	#active = $state(true);
	readonly #epoch = accountEpoch();
	readonly #release = registerAccountCache({
		reset: () => {
			this.#active = false;
		},
	});

	loadError = $state<Error | null>(null);

	constructor(private readonly profileId: number) {}

	get #hasOwner(): boolean {
		return Number.isSafeInteger(this.profileId) && this.profileId > 0;
	}

	get loading(): boolean {
		return this.#hasOwner && !this.enabled && this.loadError === null;
	}

	async load(): Promise<void> {
		if (!this.#hasOwner || !this.#active || preferencesLoaded()) return;
		this.loadError = null;
		try {
			await getPreferences();
		} catch (error) {
			if (this.#active)
				this.loadError =
					error instanceof Error
						? error
						: new Error("Inbox preferences unavailable");
		}
	}

	get enabled(): boolean {
		return (
			this.#active &&
			isAccountEpochCurrent(this.#epoch) &&
			this.#hasOwner &&
			preferencesLoaded()
		);
	}

	get entries(): readonly HiddenConversation[] {
		const hidden = preferencesSnapshot().hiddenInbox;
		return this.enabled && hidden?.profileId === this.profileId
			? hidden.entries
			: [];
	}

	destroy(): void {
		this.#active = false;
		this.#release();
	}

	async setHidden(
		entries: readonly HiddenConversation[],
		hide: boolean,
	): Promise<boolean> {
		if (!this.enabled) return false;
		try {
			await updatePreferences(({ hiddenInbox }) => {
				if (!this.enabled) throw new Error("Inbox account changed");
				if (!hide && hiddenInbox?.profileId !== this.profileId)
					return {};
				const previous =
					hiddenInbox?.profileId === this.profileId
						? hiddenInbox.entries
						: [];
				const next = updateHiddenConversations(previous, entries, hide);
				return {
					hiddenInbox:
						next.length > 0
							? { profileId: this.profileId, entries: next }
							: null,
				};
			});
			if (hide && this.enabled)
				void purgeSavedChats(
					entries.map(({ id }) => id),
					this.#epoch,
				);
			return this.enabled;
		} catch (error) {
			if (this.enabled)
				showErrorToast({
					label: t("chat.conversations.hidden.failed"),
					error,
				});
			return false;
		}
	}
}
