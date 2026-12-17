import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAlbumSharesMock, shareAlbumMock, unshareAlbumMock } = vi.hoisted(
	() => ({
		getAlbumSharesMock: vi.fn(),
		shareAlbumMock: vi.fn(),
		unshareAlbumMock: vi.fn(),
	}),
);

vi.mock("#lib/api/messaging/albums.ts", () => ({
	getAlbumShares: getAlbumSharesMock,
	shareAlbum: shareAlbumMock,
	unshareAlbum: unshareAlbumMock,
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import { albumShares } from "#lib/chat/album-shares.svelte.ts";
import { AlbumSharedWith } from "./shared-with-state.svelte";

const ALBUM_ID = 903;

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => (resolve = r));
	return { promise, resolve };
}

beforeEach(() => {
	getAlbumSharesMock.mockReset();
	shareAlbumMock.mockReset().mockResolvedValue(undefined);
	unshareAlbumMock.mockReset().mockResolvedValue(undefined);
	clearAccountCaches();
});

describe("AlbumSharedWith", () => {
	it("shows the album's own count until the list arrives", async () => {
		getAlbumSharesMock.mockResolvedValue({ profileIds: [11, 22, 33] });
		const shares = new AlbumSharedWith({
			albumId: ALBUM_ID,
			sharedCount: 13,
		});

		expect(shares.count, "seeded from the album payload").toBe(13);
		await shares.load();
		expect(shares.count, "the fetched list wins").toBe(3);
	});

	it("reports an empty list even when the seed disagreed", async () => {
		getAlbumSharesMock.mockResolvedValue({ profileIds: [] });
		const shares = new AlbumSharedWith({
			albumId: ALBUM_ID,
			sharedCount: 4,
		});

		await shares.load();
		expect(shares.count).toBe(0);
	});

	it("counts everyone the album is shared with", async () => {
		getAlbumSharesMock.mockResolvedValue({ profileIds: [11, 22, 33] });
		const shares = new AlbumSharedWith({
			albumId: ALBUM_ID,
			sharedCount: 0,
		});

		expect(shares.count).toBe(0);
		await expect(shares.load()).resolves.toEqual([11, 22, 33]);
		expect(shares.count).toBe(3);
		expect(
			albumShares.isSharedWith({ albumId: ALBUM_ID, profileId: 22 }),
		).toBe(true);
	});

	it("drops one profile on unshare and puts it back on re-share", async () => {
		getAlbumSharesMock.mockResolvedValue({ profileIds: [11, 22] });
		const shares = new AlbumSharedWith({
			albumId: ALBUM_ID,
			sharedCount: 0,
		});
		await shares.load();

		await shares.setShared({ profileId: 22, shared: false });
		expect(unshareAlbumMock).toHaveBeenCalledWith({
			albumId: ALBUM_ID,
			profileIds: [22],
		});
		expect(shares.count).toBe(1);
		expect(
			albumShares.isSharedWith({ albumId: ALBUM_ID, profileId: 22 }),
		).toBe(false);

		await shares.setShared({ profileId: 22, shared: true });
		expect(shareAlbumMock).toHaveBeenCalledWith({
			albumId: ALBUM_ID,
			profileIds: [22],
		});
		expect(shares.count).toBe(2);
	});

	it("leaves the count untouched when the request fails", async () => {
		getAlbumSharesMock.mockResolvedValue({ profileIds: [11] });
		const shares = new AlbumSharedWith({
			albumId: ALBUM_ID,
			sharedCount: 0,
		});
		await shares.load();
		unshareAlbumMock.mockRejectedValue(new Error("403"));

		await expect(
			shares.setShared({ profileId: 11, shared: false }),
		).rejects.toThrow("403");
		expect(shares.count).toBe(1);
	});

	it("drops an old account’s pending recipient list after a reset", async () => {
		const pending = Promise.withResolvers<{ profileIds: number[] }>();
		getAlbumSharesMock.mockReturnValueOnce(pending.promise);
		const oldEditor = new AlbumSharedWith({
			albumId: ALBUM_ID,
			sharedCount: 1,
		});
		const loading = oldEditor.load();

		clearAccountCaches();
		getAlbumSharesMock.mockResolvedValueOnce({ profileIds: [22] });
		const currentEditor = new AlbumSharedWith({
			albumId: ALBUM_ID,
			sharedCount: 1,
		});
		await currentEditor.load();
		pending.resolve({ profileIds: [11] });

		await expect(loading).resolves.toEqual([]);
		expect(
			albumShares.isSharedWith({ albumId: ALBUM_ID, profileId: 22 }),
		).toBe(true);
		expect(
			albumShares.isSharedWith({ albumId: ALBUM_ID, profileId: 11 }),
		).toBe(false);
	});

	it("does not apply a failed old-account revocation to the new list", async () => {
		getAlbumSharesMock.mockResolvedValueOnce({ profileIds: [11] });
		const oldEditor = new AlbumSharedWith({
			albumId: ALBUM_ID,
			sharedCount: 1,
		});
		await oldEditor.load();
		const pending = Promise.withResolvers<void>();
		unshareAlbumMock.mockReturnValueOnce(pending.promise);
		const change = oldEditor.setShared({ profileId: 11, shared: false });

		clearAccountCaches();
		getAlbumSharesMock.mockResolvedValueOnce({ profileIds: [22] });
		const currentEditor = new AlbumSharedWith({
			albumId: ALBUM_ID,
			sharedCount: 1,
		});
		await currentEditor.load();
		pending.reject(new Error("old request failed"));

		await expect(change).resolves.toBeUndefined();
		expect(
			albumShares.isSharedWith({ albumId: ALBUM_ID, profileId: 11 }),
		).toBe(false);
		await oldEditor.setShared({ profileId: 22, shared: false });
		expect(unshareAlbumMock).toHaveBeenCalledTimes(1);
	});

	it("ignores a load that resolves after an unshare", async () => {
		const slow = deferred<{ profileIds: number[] }>();
		getAlbumSharesMock.mockReturnValueOnce(slow.promise);
		const shares = new AlbumSharedWith({
			albumId: ALBUM_ID,
			sharedCount: 0,
		});
		const loading = shares.load();

		getAlbumSharesMock.mockResolvedValue({ profileIds: [11, 22] });
		await shares.load();
		await shares.setShared({ profileId: 22, shared: false });

		slow.resolve({ profileIds: [11, 22] });
		await expect(loading).resolves.toEqual([11]);

		expect(shares.count, "the stale answer did not resurrect 22").toBe(1);
	});
});
