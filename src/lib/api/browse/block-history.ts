import { writable } from "svelte/store";
import z from "zod";

import { signedInProfileIdSnapshot } from "#lib/api/current-session.ts";
import { now } from "#lib/util/clock.ts";

const prefix = "account:block-history:v1:";
const limit = 100;
const eventSchema = z.object({
	profileId: z.number().int().positive(),
	action: z.enum(["block", "unblock"]),
	at: z.number().int().nonnegative().max(8.64e15),
});

type BlockEvent = z.infer<typeof eventSchema>;

const revisions = writable(0);
export const blockHistoryRevision = { subscribe: revisions.subscribe };

// Same app-local, account-keyed storage as the last-viewed markers.
// The platform may deny storage; history must never affect blocking itself.
export function readOwnBlockHistory(account: number | null): BlockEvent[] {
	if (account === null || account !== signedInProfileIdSnapshot()) return [];
	try {
		return (
			z
				.array(eventSchema)
				.max(limit)
				.safeParse(
					JSON.parse(localStorage.getItem(prefix + account) ?? "[]"),
				).data ?? []
		);
	} catch {
		return [];
	}
}

export function recordOwnBlockAction(
	account: number | null,
	profileId: number,
	action: BlockEvent["action"],
): void {
	if (account === null || account !== signedInProfileIdSnapshot()) return;
	const event = eventSchema.safeParse({ profileId, action, at: now() });
	if (!event.success) return;
	try {
		const next = [event.data, ...readOwnBlockHistory(account)].slice(
			0,
			limit,
		);
		localStorage.setItem(prefix + account, JSON.stringify(next));
		revisions.update((value) => value + 1);
	} catch {
		// A local history write is not a service failure.
	}
}

export function clearStoredBlockHistory(): void {
	try {
		for (const key of Object.keys(localStorage))
			if (key.startsWith(prefix)) localStorage.removeItem(key);
	} catch {
		// Web storage can be unavailable during sign-out.
	}
	revisions.update((value) => value + 1);
}
