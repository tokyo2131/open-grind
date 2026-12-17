import { describe, expect, it, vi } from "vitest";

import {
	confirmedSnapshotRows,
	recheckLoadedSavedRows,
	retainSavedSearchScope,
	verifiedSavedRows,
	visibleSavedSearchRows,
	withSavedThread,
} from "./saved-chat-history";

const received = (messageId: string, value: string, status = "sent") => ({
	messageId,
	timestamp: 47,
	status,
	type: "Text",
	unsent: false,
	body: { text: value },
});

describe("saved chat history", () => {
	it("saves only confirmed plain text and never resurrects a removed copy", () => {
		const rows = confirmedSnapshotRows([
			received("ok", "text"),
			received("send", "not sent", "pending"),
			received("failed", "not sent", "error"),
			{ ...received("photo", "do not keep"), type: "Image" },
			{ ...received("removed", "old"), unsent: true },
			received("removed", "old"),
			received("ok", "duplicate"),
		]);
		expect(rows.map(({ messageId, text }) => [messageId, text])).toEqual([
			["ok", "text"],
		]);
	});

	it("only returns saved matches that still agree with the current loaded thread", () => {
		const live = [
			received("ok", "Café"),
			received("edited", "different"),
			{ ...received("removed", "cafe"), unsent: true },
		];
		const saved = [
			{ messageId: "ok", text: "Café", timestamp: 47 },
			{ messageId: "edited", text: "cafe", timestamp: 47 },
			{ messageId: "gone", text: "cafe", timestamp: 47 },
			{ messageId: "removed", text: "cafe", timestamp: 47 },
			{ messageId: "ok", text: "Café", timestamp: 47 },
		];
		expect(verifiedSavedRows(saved, live, "cafe")).toEqual([
			{ messageId: "ok", text: "Café", timestamp: 47 },
		]);
	});

	it("keeps a verified older hit but suppresses a loaded hit that has vanished", () => {
		const known = received("known", "Old café");
		const older = { messageId: "older", text: "Older café", timestamp: 47 };
		const result = retainSavedSearchScope(
			[...confirmedSnapshotRows([known]), older],
			[known],
		);
		expect(visibleSavedSearchRows(result, [], "cafe")).toEqual([older]);
		expect(
			visibleSavedSearchRows(
				result,
				[{ ...received("older", older.text), unsent: true }],
				"cafe",
			),
		).toEqual([]);
	});

	it("rechecks only older known ids and rejects missing, changed or unsent records", async () => {
		const newest = received("new", "latest");
		const older = received("old", "older text");
		const gone = received("gone", "previous text");
		const changed = received("changed", "original");
		const removed = received("removed", "removed");
		const fetchOlder = vi
			.fn()
			.mockResolvedValue([
				older,
				received("changed", "revised by provider"),
				{ ...removed, unsent: true },
				removed,
				received("unrelated", "unrequested text"),
			]);

		await expect(
			recheckLoadedSavedRows({
				wanted: confirmedSnapshotRows([
					newest,
					older,
					gone,
					changed,
					removed,
				]),
				recent: [newest],
				allowed: () => true,
				fetchOlder,
			}),
		).resolves.toEqual(confirmedSnapshotRows([newest, older]));
		expect(fetchOlder).toHaveBeenCalledExactlyOnceWith([
			"old",
			"gone",
			"changed",
			"removed",
		]);
	});

	it("caps explicit rechecks and stops before the next batch after scope changes", async () => {
		const wanted = Array.from({ length: 201 }, (_, index) =>
			received(String(index), "older text"),
		);
		let allowed = true;
		const fetchOlder = vi.fn((ids: string[]) =>
			Promise.resolve(ids.map((id) => received(id, "older text"))),
		);
		const input = {
			wanted: confirmedSnapshotRows(wanted),
			recent: [],
			allowed: () => allowed,
			fetchOlder,
		};
		await expect(recheckLoadedSavedRows(input)).resolves.toHaveLength(200);
		expect(fetchOlder.mock.calls.map(([ids]) => ids.length)).toEqual([
			50, 50, 50, 50,
		]);

		fetchOlder.mockClear();
		fetchOlder.mockImplementationOnce(() => {
			allowed = false;
			return Promise.resolve([wanted[0]!]);
		});
		await expect(recheckLoadedSavedRows(input)).resolves.toEqual([]);
		expect(fetchOlder).toHaveBeenCalledOnce();
	});

	it("does not submit a write after a delayed ticket returns to the wrong scope", async () => {
		let allowed = true;
		const transport = {
			open: vi.fn(() => {
				allowed = false;
				return Promise.resolve("ticket");
			}),
			close: vi.fn().mockResolvedValue(undefined),
		};
		const write = vi.fn().mockResolvedValue(undefined);
		await expect(
			withSavedThread({
				transport,
				conversationId: "2:42",
				allowed: () => allowed,
				run: write,
			}),
		).resolves.toBeUndefined();
		expect(write).not.toHaveBeenCalled();
		expect(transport.close).toHaveBeenCalledWith("ticket");
	});

	it("drops old results on account change and never opens hidden or locked conversations", async () => {
		let allowed = true;
		const transport = {
			open: vi.fn().mockResolvedValue("ticket"),
			close: vi.fn().mockResolvedValue(undefined),
		};
		const read = vi.fn(() => {
			allowed = false;
			return Promise.resolve(["private"]);
		});
		await expect(
			withSavedThread({
				transport,
				conversationId: "2:42",
				allowed: () => allowed,
				run: read,
			}),
		).resolves.toBeUndefined();
		await expect(
			withSavedThread({
				transport,
				conversationId: "2:42",
				allowed: () => allowed,
				run: read,
			}),
		).resolves.toBeUndefined();
		expect(transport.open).toHaveBeenCalledTimes(1);
		expect(transport.close).toHaveBeenCalledTimes(1);
	});
});

it("drops saved text if the scope changes while closing the native ticket", async () => {
	let allowed = true;
	const transport = {
		open: vi.fn().mockResolvedValue("ticket"),
		close: vi.fn(() => {
			allowed = false;
			return Promise.resolve();
		}),
	};
	await expect(
		withSavedThread({
			transport,
			conversationId: "2:42",
			allowed: () => allowed,
			run: vi.fn().mockResolvedValue(["private"]),
		}),
	).resolves.toBeUndefined();
});
