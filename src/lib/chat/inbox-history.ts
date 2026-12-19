import {
	getConversationMessages,
	refreshMessagesById,
} from "#lib/api/messaging/messages.ts";
import { getProfile } from "#lib/api/users/profiles.ts";
import type { ApiResponseMessage } from "#lib/model/messaging/messages.ts";
import { foldSearchText } from "./conversation-search";
import {
	HISTORY_BATCH,
	HISTORY_MATCH_LIMIT,
	type HistoryMatch,
	type HistoryMode,
	type HistoryThread,
} from "./inbox-history-scope";
import { saveVerifiedThread, searchSavedThread } from "./recheck-saved-thread";
import {
	type ArchiveText,
	confirmedSnapshotRows,
	verifiedSavedRows,
} from "./saved-chat-history";
export { inboxHistoryThreads } from "./inbox-history-scope";
export type { HistoryThread } from "./inbox-history-scope";
const PAGE_LIMIT = 3;
const ID_BATCH = 50;
type ThreadAllowed = (thread: HistoryThread) => boolean;

function scoped(rows: readonly ApiResponseMessage[], thread: HistoryThread) {
	return rows
		.filter((row) => row.conversationId === thread.id)
		.map((row) => ({ ...row, status: "sent" }));
}

async function fetchVerified(
	thread: HistoryThread,
	candidates: readonly ArchiveText[],
	allowed: ThreadAllowed,
	ownId?: number,
): Promise<ArchiveText[]> {
	const result: ArchiveText[] = [];
	// Do not rely on a stale cached archive or the original search result for export.
	for (let index = 0; index < candidates.length; index += ID_BATCH) {
		if (!allowed(thread)) return [];
		const batch = candidates.slice(index, index + ID_BATCH);
		const answer = await refreshMessagesById({
			conversationId: thread.id,
			messageIds: batch.map((row) => row.messageId),
		});
		if (!allowed(thread)) return [];
		const requested = new Set(batch.map((row) => row.messageId));
		const verified = scoped(answer.messages, thread).filter(
			(row) =>
				requested.has(row.messageId) &&
				(ownId === undefined || row.senderId === ownId || row.unsent),
		);
		result.push(...verifiedSavedRows(batch, verified));
	}
	return result;
}

async function searchCurrent(
	thread: HistoryThread,
	needle: string,
	allowed: ThreadAllowed,
): Promise<{ matches: ArchiveText[]; partial: boolean }> {
	const profile = await getProfile(thread.peerId);
	if (!allowed(thread) || profile.profileId !== thread.peerId)
		return { matches: [], partial: false };
	const rows: ReturnType<typeof scoped> = [];
	const seen = new Set<string>();
	let cursor: string | undefined;
	let partial = false;
	for (let page = 0; page < PAGE_LIMIT; page++) {
		if (!allowed(thread)) return { matches: [], partial: false };
		const current = await getConversationMessages({
			conversationId: thread.id,
			pageKey: cursor,
		});
		if (!allowed(thread) || current.profile.profileId !== thread.peerId)
			return { matches: [], partial: false };
		rows.push(...scoped(current.messages, thread));
		const next = current.messages.at(-1)?.messageId;
		partial = Boolean(next && !seen.has(next));
		if (!next || seen.has(next)) break;
		seen.add(next);
		cursor = next;
	}
	const matches = confirmedSnapshotRows(rows).filter((row) =>
		foldSearchText(row.text).includes(needle),
	);
	return {
		matches: await fetchVerified(
			thread,
			matches.slice(0, HISTORY_MATCH_LIMIT),
			allowed,
		),
		partial: partial || matches.length > HISTORY_MATCH_LIMIT,
	};
}

export async function scanInboxHistory({
	threads,
	mode,
	query,
	allowed,
	progress,
}: {
	threads: readonly HistoryThread[];
	mode: HistoryMode;
	query: string;
	allowed: ThreadAllowed;
	progress: (scanned: number) => void;
}): Promise<{ matches: HistoryMatch[]; failed: number; partial: boolean }> {
	const needle = foldSearchText(query);
	const matches: HistoryMatch[] = [];
	let failed = 0,
		partial = threads.length > HISTORY_BATCH;
	if (!needle) return { matches, failed, partial };
	for (const [index, thread] of threads.slice(0, HISTORY_BATCH).entries()) {
		if (!allowed(thread)) {
			progress(index + 1);
			continue;
		}
		try {
			const result =
				mode === "current"
					? await searchCurrent(thread, needle, allowed)
					: {
							matches:
								(await searchSavedThread({
									conversationId: thread.id,
									peerId: thread.peerId,
									messages: () => [],
									search: query,
									allowed: () => allowed(thread),
								})) ?? [],
							partial: false,
						};
			if (allowed(thread)) {
				matches.push(
					...result.matches.map((row) => ({ ...row, thread })),
				);
				partial ||= result.partial;
			}
		} catch {
			if (allowed(thread)) failed++;
		}
		progress(index + 1);
		if (matches.length >= HISTORY_MATCH_LIMIT) {
			partial = true;
			break;
		}
	}
	return {
		matches: matches
			.filter((row) => allowed(row.thread))
			.toSorted((a, b) => b.timestamp - a.timestamp)
			.slice(0, HISTORY_MATCH_LIMIT),
		failed,
		partial,
	};
}

export async function exportOwnInboxMatches(
	matches: readonly HistoryMatch[],
	owner: number,
	allowed: ThreadAllowed,
): Promise<{ timestamp: number; text: string; thread: number }[]> {
	if (
		!Number.isSafeInteger(owner) ||
		owner <= 0 ||
		!matches.every((row) => allowed(row.thread))
	)
		return [];
	const groups = new Map<string, HistoryMatch[]>();
	for (const row of matches.slice(0, HISTORY_MATCH_LIMIT)) {
		if (!allowed(row.thread)) continue;
		const group = groups.get(row.thread.id) ?? [];
		group.push(row);
		groups.set(row.thread.id, group);
	}
	const output: { timestamp: number; text: string; thread: number }[] = [];
	let index = 0;
	for (const group of groups.values()) {
		const thread = group[0]!.thread;
		if (!allowed(thread)) continue;
		const profile = await getProfile(thread.peerId);
		if (!allowed(thread) || profile.profileId !== thread.peerId) return [];
		const rows = await fetchVerified(thread, group, allowed, owner);
		if (!allowed(thread)) continue;
		index++;
		output.push(
			...rows.map(({ timestamp, text }) => ({
				timestamp,
				text,
				thread: index,
			})),
		);
	}
	// Refuse the entire export if the scope changed while verifying any thread.
	return [...groups.values()].every((group) => allowed(group[0]!.thread))
		? output
		: [];
}

/** Explicitly save the latest confirmed texts from visible conversations into the existing encrypted archive. */
export async function saveInboxHistoryBatch({
	threads,
	allowed,
	progress,
}: {
	threads: readonly HistoryThread[];
	allowed: ThreadAllowed;
	progress: (scanned: number) => void;
}): Promise<{ saved: number; failed: number }> {
	let saved = 0,
		failed = 0;
	for (const [index, thread] of threads.slice(0, HISTORY_BATCH).entries()) {
		if (!allowed(thread)) {
			progress(index + 1);
			continue;
		}
		try {
			const current = await getConversationMessages({
				conversationId: thread.id,
			});
			if (
				allowed(thread) &&
				current.profile.profileId === thread.peerId
			) {
				const messages = scoped(current.messages, thread);
				if (
					confirmedSnapshotRows(messages).length &&
					(await saveVerifiedThread({
						conversationId: thread.id,
						peerId: thread.peerId,
						messages: () => messages,
						allowed: () => allowed(thread),
						retainExisting: true,
					}))
				)
					saved++;
			}
		} catch {
			if (allowed(thread)) failed++;
		}
		progress(index + 1);
	}
	return { saved, failed };
}
