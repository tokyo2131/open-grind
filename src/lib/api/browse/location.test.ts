import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { fetchRestMock } = vi.hoisted(() => ({ fetchRestMock: vi.fn() }));

vi.mock("#lib/api/transport.ts", () => ({ fetchRest: fetchRestMock }));

const { getPlaces, PLACE_SEARCH_TIMED_OUT, PLACE_SEARCH_TIMEOUT_MS } =
	await import("./location");

beforeEach(() => {
	fetchRestMock.mockReset();
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

it("returns places when the search answers in time", async () => {
	fetchRestMock.mockResolvedValue({
		jsonParsed: () => ({
			places: [
				{
					name: "Café Central",
					address: "Herrengasse 14, Wien",
					lat: 48.21,
					lon: 16.37,
					importance: 0.5,
				},
			],
		}),
	});

	await expect(getPlaces({ query: "cafe" })).resolves.toEqual({
		places: [
			{
				name: "Café Central",
				address: "Herrengasse 14, Wien",
				lat: 48.21,
				lon: 16.37,
				importance: 0.5,
			},
		],
	});
	expect(fetchRestMock.mock.calls[0]?.[1]).toMatchObject({
		abortController: expect.any(AbortController),
	});
});

it("stops a place search that never answers", async () => {
	fetchRestMock.mockReturnValue(new Promise(() => {}));
	const pending = getPlaces({ query: "cafe" });
	const timedOut = expect(pending).rejects.toThrow(PLACE_SEARCH_TIMED_OUT);

	await vi.advanceTimersByTimeAsync(PLACE_SEARCH_TIMEOUT_MS - 1);
	expect(
		fetchRestMock.mock.calls[0]?.[1]?.abortController.signal.aborted,
	).toBe(false);

	await vi.advanceTimersByTimeAsync(1);
	await timedOut;
	expect(
		fetchRestMock.mock.calls[0]?.[1]?.abortController.signal.aborted,
	).toBe(true);
});
