import { SvelteMap } from "svelte/reactivity";

import {
	accountEpoch,
	accountScoped,
	isAccountEpochCurrent,
} from "#lib/api/account-caches.ts";
import {
	isProfileViewable,
	onProfileViewabilityChange,
} from "#lib/api/users/profile-viewability.ts";
import { viewedMeV1NewViewReceivedEventSchema, ws } from "#lib/ws.svelte.ts";

const MAX_UNSEEN_VIEWERS = 100;

class ProfileViewBadge {
	readonly #epoch = accountEpoch();
	readonly #unseen = new SvelteMap<number, number>();
	#seenThrough = 0;
	#destroyed = false;

	readonly #viewability = onProfileViewabilityChange(
		({ profileId, viewable }) => {
			if (!viewable) this.#unseen.delete(profileId);
		},
	);

	readonly #subscription = ws
		.on(
			"viewed_me.v1.new_view_received",
			viewedMeV1NewViewReceivedEventSchema,
			({ payload }) => {
				const recent = payload.mostRecent;
				if (
					this.#destroyed ||
					!isAccountEpochCurrent(this.#epoch) ||
					recent === null ||
					recent.timestamp <= this.#seenThrough ||
					!isProfileViewable(recent.profileId)
				)
					return;
				const prior = this.#unseen.get(recent.profileId);
				if (prior !== undefined && prior >= recent.timestamp) return;
				this.#unseen.set(recent.profileId, recent.timestamp);
				if (this.#unseen.size <= MAX_UNSEEN_VIEWERS) return;
				let oldest = recent.profileId;
				for (const [profileId, timestamp] of this.#unseen) {
					if (timestamp < (this.#unseen.get(oldest) ?? Infinity))
						oldest = profileId;
				}
				this.#unseen.delete(oldest);
			},
		)
		.catch(() => undefined);

	get hasUnseen(): boolean {
		return this.#unseen.size > 0;
	}

	markViewed(): void {
		for (const timestamp of this.#unseen.values())
			this.#seenThrough = Math.max(this.#seenThrough, timestamp);
		this.#unseen.clear();
	}

	destroy(): void {
		this.#destroyed = true;
		this.#unseen.clear();
		this.#viewability();
		void this.#subscription.then((unsubscribe) => unsubscribe?.());
	}
}

export const getProfileViewBadge = accountScoped(() => new ProfileViewBadge());
