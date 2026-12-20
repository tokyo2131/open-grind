import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchRestMock } = vi.hoisted(() => ({ fetchRestMock: vi.fn() }));

vi.mock("#lib/api/transport.ts", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/api/transport.ts")>()),
	fetchRest: fetchRestMock,
}));

import {
	createSavedPhrase,
	deleteSavedPhrase,
	getSavedPhrases,
	noteSavedPhraseUsed,
} from "./phrases";

function response(data: unknown) {
	return {
		jsonParsed: (schema: { parse: (value: unknown) => unknown }) =>
			schema.parse(data),
		assertOk: () => undefined,
	};
}

beforeEach(() => fetchRestMock.mockReset());

describe("saved phrases", () => {
	it("loads the account phrase list", async () => {
		fetchRestMock.mockResolvedValue(
			response({
				phrases: [{ id: "p1", text: "On my way", type: "user" }],
			}),
		);

		await expect(getSavedPhrases()).resolves.toEqual([
			{ id: "p1", text: "On my way", type: "user" },
		]);
		expect(fetchRestMock).toHaveBeenCalledWith("/v1/chat/phrases");
	});

	it("creates, deletes and records use of a phrase", async () => {
		fetchRestMock
			.mockResolvedValueOnce(
				response({ phrase: { id: "p2", text: "Here", type: "user" } }),
			)
			.mockResolvedValue(response({}));

		await expect(createSavedPhrase("Here")).resolves.toEqual({
			id: "p2",
			text: "Here",
			type: "user",
		});
		await deleteSavedPhrase("p2");
		await noteSavedPhraseUsed("p2");

		expect(fetchRestMock).toHaveBeenNthCalledWith(1, "/v1/chat/phrases", {
			method: "POST",
			body: { text: "Here" },
		});
		expect(fetchRestMock).toHaveBeenNthCalledWith(
			2,
			"/v3/me/prefs/phrases/p2",
			{ method: "DELETE" },
		);
		expect(fetchRestMock).toHaveBeenNthCalledWith(
			3,
			"/v4/phrases/frequency/p2",
			{ method: "POST" },
		);
	});
});
