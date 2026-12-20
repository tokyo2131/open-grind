import z from "zod";

import { fetchRest } from "#lib/api/transport.ts";

export const savedPhraseSchema = z.object({
	id: z.string(),
	text: z.string(),
	type: z.string(),
});

export type SavedPhrase = z.infer<typeof savedPhraseSchema>;

const savedPhrasesResponseSchema = z.object({
	phrases: z.array(savedPhraseSchema),
});

export async function getSavedPhrases(): Promise<SavedPhrase[]> {
	const response = await fetchRest("/v1/chat/phrases").then((res) =>
		res.jsonParsed(savedPhrasesResponseSchema),
	);
	return response.phrases;
}

export async function createSavedPhrase(text: string): Promise<SavedPhrase> {
	const response = await fetchRest("/v1/chat/phrases", {
		method: "POST",
		body: { text },
	}).then((res) => res.jsonParsed(z.object({ phrase: savedPhraseSchema })));
	return response.phrase;
}

export async function deleteSavedPhrase(id: string): Promise<void> {
	await fetchRest(`/v3/me/prefs/phrases/${encodeURIComponent(id)}`, {
		method: "DELETE",
	}).then((res) => res.assertOk());
}

export async function noteSavedPhraseUsed(id: string): Promise<void> {
	await fetchRest(`/v4/phrases/frequency/${encodeURIComponent(id)}`, {
		method: "POST",
	}).then((res) => res.assertOk());
}
