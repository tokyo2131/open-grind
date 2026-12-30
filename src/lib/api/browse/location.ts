import z from "zod";

import { fetchRest } from "#lib/api/transport.ts";
import { coarsenGeohash } from "#lib/model/geohash.ts";

const placesResponseSchema = z.object({
	places: z.array(
		z.object({
			name: z.string(),
			address: z.string().nullable(),
			lat: z.number(),
			lon: z.number(),
			importance: z.number(),
		}),
	),
});

export async function updateLocation({ geohash }: { geohash: string }) {
	return await fetchRest("/v4/location", {
		method: "PUT",
		body: { geohash: coarsenGeohash(geohash) },
	}).then((res) => res.assertOk());
}

export const PLACE_SEARCH_TIMEOUT_MS = 10_000;
export const PLACE_SEARCH_TIMED_OUT = "place-search-timed-out";

export async function getPlaces({ query }: { query: string }) {
	const abortController = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			fetchRest(
				"/v3/places/search?" +
					new URLSearchParams({ placeName: query }).toString(),
				{ abortController },
			).then((res) => res.jsonParsed(placesResponseSchema)),
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => {
					abortController.abort();
					reject(new Error(PLACE_SEARCH_TIMED_OUT));
				}, PLACE_SEARCH_TIMEOUT_MS);
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}
