// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const location = vi.hoisted(() => ({
	getPlaces: vi.fn(),
	PLACE_SEARCH_TIMED_OUT: "place-search-timed-out",
}));

vi.mock("#lib/api/browse/location.ts", () => location);

import { untranslatableTexts } from "#lib/test/untranslatable.ts";
import PlaceSearch from "./PlaceSearch.svelte";

HTMLElement.prototype.scrollIntoView = vi.fn();

beforeEach(() => {
	location.getPlaces.mockResolvedValue({
		places: [
			{
				lat: 48.21,
				lon: 16.37,
				name: "Café Central",
				address: "Herrengasse 14, Wien",
				importance: 0.5,
			},
		],
	});
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

async function searchFor(query: string): Promise<HTMLElement> {
	render(PlaceSearch, { props: { onpick: () => {} } });
	const search = screen.getByRole("combobox");
	await fireEvent.input(search, { target: { value: query } });
	return search;
}

function controlledElement(search: HTMLElement): HTMLElement | null {
	const id = search.getAttribute("aria-controls");
	return id === null ? null : document.getElementById(id);
}

describe("PlaceSearch", () => {
	it("keeps place names and addresses out of page translation", async () => {
		const { container } = render(PlaceSearch, {
			props: { onpick: () => {} },
		});

		await fireEvent.input(screen.getByRole("combobox"), {
			target: { value: "cafe" },
		});
		await screen.findByRole("option", { name: /Café Central/ });

		expect(untranslatableTexts(container)).toEqual([
			"Café Central",
			"Herrengasse 14, Wien",
		]);
	});

	it("points the search at its results while they are shown", async () => {
		render(PlaceSearch, { props: { onpick: () => {} } });
		const search = screen.getByRole("combobox");
		expect(search.hasAttribute("aria-controls")).toBe(false);

		await fireEvent.input(search, { target: { value: "cafe" } });
		const results = await screen.findByRole("listbox", { name: "Places" });

		expect(search.getAttribute("aria-expanded")).toBe("true");
		expect(results.id).not.toBe("");
		expect(search.getAttribute("aria-controls")).toBe(results.id);
	});

	it("keeps the results when the user returns to the search before the blur delay ends", async () => {
		const search = await searchFor("cafe");
		await screen.findByRole("option", { name: /Café Central/ });
		search.focus();
		vi.useFakeTimers();
		try {
			search.blur();
			search.focus();
			await vi.advanceTimersByTimeAsync(250);

			expect(document.activeElement).toBe(search);
			expect(search.getAttribute("aria-expanded")).toBe("true");
			expect(
				screen.getByRole("option", { name: /Café Central/ }),
			).toBeTruthy();

			search.blur();
			await vi.advanceTimersByTimeAsync(250);
			expect(search.getAttribute("aria-expanded")).toBe("false");
		} finally {
			vi.useRealTimers();
		}
	});

	it("closes the results for a whitespace-only search without geocoding", async () => {
		const search = await searchFor("cafe");
		await screen.findByRole("option", { name: /Café Central/ });

		await fireEvent.input(search, { target: { value: "   " } });
		await fireEvent.keyDown(search, { key: "ArrowDown" });

		expect(search.getAttribute("aria-expanded")).toBe("false");
		expect(controlledElement(search)).toBeNull();
		expect(screen.queryByRole("option")).toBeNull();
		expect(location.getPlaces).toHaveBeenCalledTimes(1);
	});

	it("points the search at a panel that is on the page while results load", async () => {
		location.getPlaces.mockReturnValue(new Promise(() => {}));

		const search = await searchFor("cafe");

		expect(search.getAttribute("aria-expanded")).toBe("true");
		await vi.waitFor(() =>
			expect(controlledElement(search)).not.toBeNull(),
		);
		expect(screen.queryByRole("listbox")).toBeNull();
	});

	it("distinguishes loading from an empty place search and keeps focus", async () => {
		const pending = Promise.withResolvers<{ places: [] }>();
		location.getPlaces.mockReturnValueOnce(pending.promise);
		const search = await searchFor("nowhere");
		search.focus();
		const loading = await screen.findByRole("status");
		expect(loading.textContent).toContain("Loading");
		expect(screen.queryByRole("option")).toBeNull();

		pending.resolve({ places: [] });
		await vi.waitFor(() =>
			expect(screen.getByRole("status").textContent).toContain(
				"No Results",
			),
		);
		expect(document.activeElement).toBe(search);
		expect(
			controlledElement(search)?.contains(screen.getByRole("status")),
		).toBe(true);
		expect(screen.queryByRole("option")).toBeNull();
	});

	it("says the place search timed out instead of leaving the spinner up", async () => {
		location.getPlaces.mockRejectedValue(
			new Error("place-search-timed-out"),
		);
		const search = await searchFor("cafe");

		expect((await screen.findByRole("alert")).textContent).toContain(
			"Place search timed out. Try again.",
		);
		expect(search.getAttribute("aria-expanded")).toBe("true");
		expect(screen.queryByRole("status")).toBeNull();
	});

	it("points the search at a panel that is on the page when the search fails", async () => {
		location.getPlaces.mockRejectedValue(new Error("offline"));

		const search = await searchFor("cafe");
		const copyError = await screen.findByRole("button", {
			name: "Copy error details",
		});

		expect(search.getAttribute("aria-expanded")).toBe("true");
		expect(controlledElement(search)?.contains(copyError)).toBe(true);
	});

	it("keeps an 8px gap between the search bar and the locate button", () => {
		render(PlaceSearch, {
			props: { onpick: () => {}, clearsLocateButton: true },
		});
		const bar = screen.getByRole("combobox").parentElement;
		// Locate button: size-10 (2.5rem) at right-2 (0.5rem) = 3rem from the
		// edge; the bar's own p-2 adds the 0.5rem gap.
		expect(bar?.className).toContain("max-w-[calc(100%-3rem)]");
		expect(bar?.className).toContain("p-2");
	});

	it("uses the full width when there is no locate button", () => {
		render(PlaceSearch, { props: { onpick: () => {} } });
		const bar = screen.getByRole("combobox").parentElement;
		expect(bar?.className).not.toContain("max-w-");
	});
});
