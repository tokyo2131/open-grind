// @vitest-environment jsdom

import { render, screen } from "@testing-library/svelte";
import { beforeEach, expect, it, vi } from "vitest";

const getTagsMock = vi.hoisted(() => vi.fn());
vi.mock("#lib/api/users/tags.ts", () => ({ getTags: getTagsMock }));

import ProfileTags from "./ProfileTags.svelte";

beforeEach(() => vi.resetAllMocks());

it("shows each tag in the language Grindr answered in", async () => {
	getTagsMock.mockResolvedValue([
		{
			language: "fr",
			categoryCollection: [
				{
					text: "Fétiches",
					possessiveText: null,
					tags: [{ tagId: 438, text: "aisselles", key: "pits" }],
				},
			],
		},
	]);
	render(ProfileTags, { props: { tags: ["pits", "retired tag"] } });

	expect(await screen.findByText("aisselles")).toBeTruthy();
	expect(screen.queryByText("pits")).toBeNull();
	expect(screen.getByText("Retired tag")).toBeTruthy();
});

it("shows readable labels, not raw tag keys, when the list cannot be loaded", async () => {
	const logged = vi.spyOn(console, "error").mockImplementation(() => {});
	getTagsMock.mockRejectedValue(new Error("offline"));
	render(ProfileTags, { props: { tags: ["pits", "safer_sex", "ftm"] } });

	await vi.waitFor(() => expect(logged).toHaveBeenCalled());
	expect(screen.getByText("Pits")).toBeTruthy();
	expect(screen.getByText("Safer sex")).toBeTruthy();
	expect(screen.getByText("FTM")).toBeTruthy();
	expect(screen.queryByText("safer_sex")).toBeNull();
});

it("never shows a raw key while the tag list is still loading", () => {
	getTagsMock.mockReturnValue(new Promise(() => {}));
	render(ProfileTags, { props: { tags: ["leather_gear"] } });

	expect(screen.getByText("Leather gear")).toBeTruthy();
	expect(screen.queryByText("leather_gear")).toBeNull();
});

it("uses the app language rather than the first provider language", async () => {
	getTagsMock.mockResolvedValue([
		{
			language: "fr",
			categoryCollection: [
				{
					text: "Fétiches",
					possessiveText: null,
					tags: [
						{ tagId: 438, text: "Aisselles", key: "pits" },
						{ tagId: 439, text: "Café", key: "coffee" },
					],
				},
			],
		},
		{
			language: "en",
			categoryCollection: [
				{
					text: "Fetishes",
					possessiveText: null,
					tags: [{ tagId: 438, text: "Underarms", key: "pits" }],
				},
			],
		},
	]);
	render(ProfileTags, { props: { tags: ["pits", "coffee"] } });

	expect(await screen.findByText("Underarms")).toBeTruthy();
	expect(screen.queryByText("Aisselles")).toBeNull();
	expect(screen.getByText("Café")).toBeTruthy();
});
