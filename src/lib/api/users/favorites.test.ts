import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchRestMock } = vi.hoisted(() => ({ fetchRestMock: vi.fn() }));

vi.mock("#lib/api/transport.ts", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/api/transport.ts")>()),
	fetchRest: fetchRestMock,
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import {
	addFavoriteUser,
	deleteFavoriteNote,
	getFavoriteNote,
	invalidateFavoriteNote,
	putFavoriteNote,
	removeFavoriteUser,
	replaceFavoriteNotes,
} from "#lib/api/users/favorites.ts";

const assertOk = vi.fn();

beforeEach(() => {
	clearAccountCaches();
	assertOk.mockReset();
	fetchRestMock.mockReset();
	fetchRestMock.mockResolvedValue({ assertOk });
});

describe("favorites API wrappers", () => {
	it("adds favorites and asserts the response status", async () => {
		await addFavoriteUser({ profileId: 42 });

		expect(fetchRestMock).toHaveBeenCalledWith("/v3/me/favorites/42", {
			method: "POST",
		});
		expect(assertOk).toHaveBeenCalledOnce();
	});

	it("removes favorites and asserts the response status", async () => {
		await removeFavoriteUser({ profileId: 42 });

		expect(fetchRestMock).toHaveBeenCalledWith("/v3/me/favorites/42", {
			method: "DELETE",
		});
		expect(assertOk).toHaveBeenCalledOnce();
	});
});

describe("private profile notes", () => {
	const serverNote = {
		notes: "from the server",
		phoneNumber: "+44 7700 900123",
	};

	function respondWith(note: { notes: string; phoneNumber: string }) {
		fetchRestMock.mockResolvedValueOnce({
			assertOk,
			jsonParsed: (schema: { parse: (value: unknown) => unknown }) =>
				schema.parse(note),
		});
	}

	it("loads a note from the notes endpoint and reuses it while fresh", async () => {
		respondWith(serverNote);

		expect(await getFavoriteNote({ profileId: 101 })).toEqual(serverNote);
		expect(await getFavoriteNote({ profileId: 101 })).toEqual(serverNote);
		expect(fetchRestMock).toHaveBeenCalledExactlyOnceWith(
			"/v1/favorites/notes/101",
		);
	});

	it("saves a note with PUT and shows the saved note on the next load", async () => {
		const saved = { notes: "met at the gym", phoneNumber: "" };

		await putFavoriteNote({ profileId: 102, note: saved });

		expect(fetchRestMock).toHaveBeenCalledWith("/v1/favorites/notes/102", {
			method: "PUT",
			body: saved,
		});
		expect(assertOk).toHaveBeenCalledOnce();
		expect(await getFavoriteNote({ profileId: 102 })).toEqual(saved);
		expect(fetchRestMock).toHaveBeenCalledOnce();
	});

	it("deletes a note and loads it back as empty", async () => {
		respondWith(serverNote);
		await getFavoriteNote({ profileId: 103 });

		await deleteFavoriteNote({ profileId: 103 });

		expect(fetchRestMock).toHaveBeenLastCalledWith(
			"/v1/favorites/notes/103",
			{ method: "DELETE" },
		);
		expect(await getFavoriteNote({ profileId: 103 })).toEqual({
			notes: "",
			phoneNumber: "",
		});
		expect(fetchRestMock).toHaveBeenCalledTimes(2);
	});

	it("keeps the cached note when the save fails", async () => {
		respondWith(serverNote);
		await getFavoriteNote({ profileId: 104 });
		assertOk.mockImplementationOnce(() => {
			throw new Error("500");
		});

		await expect(
			putFavoriteNote({
				profileId: 104,
				note: { notes: "lost", phoneNumber: "" },
			}),
		).rejects.toThrow("500");
		expect(await getFavoriteNote({ profileId: 104 })).toEqual(serverNote);
	});

	it.each([
		["save", () => putFavoriteNote({ profileId: 106, note: serverNote })],
		["delete", () => deleteFavoriteNote({ profileId: 106 })],
		[
			"replace",
			() =>
				replaceFavoriteNotes({
					notes: [{ counterpartyId: 106, ...serverNote }],
				}),
		],
	] as const)(
		"does not restore an old account's note cache after a pending %s",
		async (_action, write) => {
			const pending = Promise.withResolvers<{
				assertOk: typeof assertOk;
			}>();
			fetchRestMock.mockReturnValueOnce(pending.promise);
			const completion = write();

			clearAccountCaches();
			const currentAccountNote = { notes: "new scope", phoneNumber: "" };
			respondWith(currentAccountNote);
			expect(await getFavoriteNote({ profileId: 106 })).toEqual(
				currentAccountNote,
			);

			pending.resolve({ assertOk });
			await completion;
			expect(await getFavoriteNote({ profileId: 106 })).toEqual(
				currentAccountNote,
			);
			expect(fetchRestMock).toHaveBeenCalledTimes(2);
		},
	);

	it("reloads from the server after the note is invalidated", async () => {
		respondWith(serverNote);
		await getFavoriteNote({ profileId: 105 });
		invalidateFavoriteNote({ profileId: 105 });
		const edited = { notes: "edited elsewhere", phoneNumber: "" };
		respondWith(edited);

		expect(await getFavoriteNote({ profileId: 105 })).toEqual(edited);
		expect(fetchRestMock).toHaveBeenCalledTimes(2);
	});
});
