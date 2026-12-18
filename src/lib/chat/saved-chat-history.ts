import { invoke } from "@tauri-apps/api/core";
import z from "zod";

import {
	accountEpoch,
	isAccountEpochCurrent,
} from "#lib/api/account-caches.ts";
import { looksLikeIos } from "#lib/platform/os.ts";

export type SnapshotSource = {
	readonly messageId: string;
	readonly timestamp: number;
	readonly status: string;
	readonly type: string;
	readonly unsent: boolean;
	readonly body?: unknown;
};

const archiveTextSchema = z.object({
	messageId: z.string(),
	timestamp: z.int().nonnegative(),
	text: z.string(),
});
export type ArchiveText = z.infer<typeof archiveTextSchema>;

export function confirmedSnapshotRows(
	messages: readonly SnapshotSource[],
): ArchiveText[] {
	const removed = new Set(
		messages.filter((row) => row.unsent).map((row) => row.messageId),
	);
	const found = new Set<string>();
	const rows: ArchiveText[] = [];
	const encoder = new TextEncoder();
	for (const row of messages) {
		if (
			row.type !== "Text" ||
			row.status !== "sent" ||
			removed.has(row.messageId) ||
			found.has(row.messageId)
		)
			continue;
		const body = row.body as { text?: unknown } | null | undefined;
		const text = body?.text;
		if (
			typeof text !== "string" ||
			!text.trim() ||
			encoder.encode(text).length > 4096
		)
			continue;
		found.add(row.messageId);
		rows.push({ messageId: row.messageId, timestamp: row.timestamp, text });
		if (rows.length === 2000) break;
	}
	return rows;
}

function normalise(value: string): string {
	return value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLocaleLowerCase()
		.trim();
}

/** Return current verified text, not text supplied by the saved copy. */
export function verifiedSavedRows(
	saved: readonly ArchiveText[],
	current: readonly SnapshotSource[],
	query?: string,
): ArchiveText[] {
	const needle = query === undefined ? null : normalise(query);
	if (needle === "") return [];
	const copies = new Map(saved.map((row) => [row.messageId, row]));
	return confirmedSnapshotRows(current).filter((row) => {
		const copy = copies.get(row.messageId);
		return (
			copy?.timestamp === row.timestamp &&
			copy.text === row.text &&
			(needle === null || normalise(row.text).includes(needle))
		);
	});
}

/** Candidates for a provider recheck, not displayable archive results. */
export function savedSearchCandidates(
	rows: readonly ArchiveText[],
	loaded: readonly SnapshotSource[],
	query: string,
): ArchiveText[] {
	const needle = normalise(query);
	if (!needle) return [];
	const present = new Set(loaded.map((row) => row.messageId));
	const verified = new Set(
		verifiedSavedRows(rows, loaded, query).map((row) => row.messageId),
	);
	const seen = new Set<string>();
	return rows.filter((row) => {
		if (seen.has(row.messageId) || !normalise(row.text).includes(needle))
			return false;
		if (present.has(row.messageId) && !verified.has(row.messageId))
			return false;
		seen.add(row.messageId);
		return true;
	});
}

export type VerifiedSavedSearch = {
	rows: readonly ArchiveText[];
	loadedIds: ReadonlySet<string>;
};

export function retainSavedSearchScope(
	rows: readonly ArchiveText[],
	loaded: readonly SnapshotSource[],
): VerifiedSavedSearch {
	const matches = new Set(rows.map((row) => row.messageId));
	return {
		rows,
		loadedIds: new Set(
			loaded
				.filter((row) => matches.has(row.messageId))
				.map((row) => row.messageId),
		),
	};
}

export function visibleSavedSearchRows(
	search: VerifiedSavedSearch,
	loaded: readonly SnapshotSource[],
	query: string,
): ArchiveText[] {
	const present = new Set(loaded.map((row) => row.messageId));
	return savedSearchCandidates(
		search.rows.filter(
			(row) =>
				!search.loadedIds.has(row.messageId) ||
				present.has(row.messageId),
		),
		loaded,
		query,
	);
}

export const SAVED_TEXT_LIMIT = 200;
const RECHECK_BATCH_SIZE = 50;

/** Recheck only known loaded candidates, never request older history pages. */
export async function recheckLoadedSavedRows({
	wanted,
	recent,
	allowed,
	fetchOlder,
}: {
	wanted: readonly ArchiveText[];
	recent: readonly SnapshotSource[];
	allowed: () => boolean;
	fetchOlder: (messageIds: string[]) => Promise<readonly SnapshotSource[]>;
}): Promise<ArchiveText[]> {
	if (!allowed()) return [];
	const candidates = wanted.slice(0, SAVED_TEXT_LIMIT);
	const recentIds = new Set(recent.map((row) => row.messageId));
	const olderIds = [
		...new Set(candidates.map((row) => row.messageId)),
	].filter((id) => !recentIds.has(id));
	const source = [...recent];
	for (let index = 0; index < olderIds.length; index += RECHECK_BATCH_SIZE) {
		if (!allowed()) return [];
		const batch = olderIds.slice(index, index + RECHECK_BATCH_SIZE);
		const response = await fetchOlder(batch);
		if (!allowed()) return [];
		const requested = new Set(batch);
		source.push(...response.filter((row) => requested.has(row.messageId)));
	}
	return allowed() ? verifiedSavedRows(candidates, source) : [];
}

type TicketTransport = {
	open: (conversationId: string) => Promise<string>;
	close: (ticket: string) => Promise<unknown>;
};

export async function withSavedThread<T>({
	transport,
	conversationId,
	allowed,
	run,
}: {
	transport: TicketTransport;
	conversationId: string;
	allowed: () => boolean;
	run: (ticket: string) => Promise<T>;
}): Promise<T | undefined> {
	if (!allowed()) return undefined;
	const ticket = await transport.open(conversationId);
	let result: T | undefined;
	try {
		if (allowed()) result = await run(ticket);
	} finally {
		await transport.close(ticket).catch(() => {});
	}
	return allowed() ? result : undefined;
}

const transport: TicketTransport = {
	async open(conversationId) {
		const result = await invoke("chat_archive_open_thread", {
			conversationId,
			visible: true,
		});
		return z.string().min(1).parse(result);
	},
	close: (ticket) => invoke("chat_archive_close_thread", { ticket }),
};

function eraseSavedThread(conversationId: string, allowed: () => boolean) {
	return withSavedThread({
		transport,
		conversationId,
		allowed,
		async run(ticket) {
			await invoke("chat_archive_replace_thread", {
				ticket,
				revision: 1,
				visible: false,
				rows: [],
			});
			return true;
		},
	});
}

async function readSnapshot(ticket: string): Promise<ArchiveText[]> {
	return z
		.array(archiveTextSchema)
		.max(2000)
		.parse(await invoke("chat_archive_read_thread", { ticket }));
}

async function writeSnapshot(ticket: string, rows: readonly ArchiveText[]) {
	await invoke("chat_archive_replace_thread", {
		ticket,
		revision: 1,
		visible: true,
		rows: rows.map((row) => ({
			...row,
			kind: "Text",
			status: "sent",
			unsent: false,
		})),
	});
	return true;
}

export const savedChatHistory = {
	eraseThread: eraseSavedThread,
	async consent() {
		return z.boolean().parse(await invoke("chat_archive_consent"));
	},
	setConsent(enabled: boolean) {
		return invoke("chat_archive_set_enabled", { enabled });
	},
	save(
		conversationId: string,
		allowed: () => boolean,
		rows: readonly ArchiveText[],
	) {
		return withSavedThread({
			transport,
			conversationId,
			allowed,
			run: (ticket) => writeSnapshot(ticket, rows),
		});
	},
	extend(
		conversationId: string,
		allowed: () => boolean,
		collect: (
			existing: readonly ArchiveText[],
		) => Promise<readonly ArchiveText[]>,
	) {
		return withSavedThread({
			transport,
			conversationId,
			allowed,
			async run(ticket) {
				const existing = await readSnapshot(ticket);
				if (!allowed()) return false;
				const rows = await collect(existing);
				if (!allowed() || rows.length === 0) return false;
				return writeSnapshot(ticket, rows);
			},
		});
	},
	read(conversationId: string, allowed: () => boolean) {
		return withSavedThread({
			transport,
			conversationId,
			allowed,
			run: readSnapshot,
		});
	},
};

// Successful hide/delete operations may drop the entire saved snapshot.
// The real account and consent are still verified again by the native transport.
export async function purgeSavedChats(
	conversationIds: readonly string[],
	epoch = accountEpoch(),
): Promise<void> {
	if (!looksLikeIos()) return;
	const allowed = () => isAccountEpochCurrent(epoch);
	for (const conversationId of conversationIds) {
		if (!allowed()) return;
		await eraseSavedThread(conversationId, allowed).catch(() => {
			// A local purge can fail while locked. Saved search independently
			// refuses hidden and unverified text instead of relying on this call.
		});
	}
}
