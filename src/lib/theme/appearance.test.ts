// @vitest-environment jsdom

import { describe, expect, it } from "vitest";

import {
	appearanceForPreset,
	appearanceSchema,
	applyAppearance,
	colorsOf,
	DEFAULT_APPEARANCE,
	editColors,
	foregroundFor,
	removeTheme,
	selectSavedTheme,
	storeTheme,
} from "./appearance";

describe("appearance themes", () => {
	it("starts on Nightgilt when nothing is stored", () => {
		expect(appearanceSchema.parse(undefined)).toEqual(DEFAULT_APPEARANCE);
		expect(colorsOf(DEFAULT_APPEARANCE).accent).toBe("#ffda32");
	});

	it("uses a preset's colours and a custom set when that is chosen", () => {
		expect(colorsOf(appearanceForPreset("tide"))).toEqual({
			accent: "#7dd3fc",
			background: "#071018",
			glass: "#e6f6ff",
		});
		expect(
			colorsOf({
				preset: "custom",
				accent: "#ff00aa",
				background: "#101010",
				glass: "#ffffff",
			}),
		).toMatchObject({ accent: "#ff00aa" });
	});

	it("drops a broken colour instead of rejecting the saved theme", () => {
		expect(
			appearanceSchema.parse({
				preset: "custom",
				accent: "gold",
				background: "#101010",
				glass: "#ffffff",
			}).accent,
		).toBe(DEFAULT_APPEARANCE.accent);
	});

	it("picks a dark label on a light accent", () => {
		expect(foregroundFor("#f5c451")).toBe("#1a140c");
		expect(foregroundFor("#24180f")).toBe("#f7f4ee");
	});

	it("writes the chosen colours onto the page", () => {
		applyAppearance(appearanceForPreset("violet"));
		expect(
			document.documentElement.style.getPropertyValue("--primary"),
		).toBe("#c4b5fd");
		expect(document.documentElement.style.getPropertyValue("--glass")).toBe(
			"#efe7ff",
		);
	});

	it("defaults to native glass and preserves an explicit opt-out", () => {
		const old = appearanceSchema.parse({
			preset: "custom",
			accent: "#fe12ab",
			background: "#111111",
			glass: "#bbbbbb",
		});
		expect(old.savedThemes).toEqual([]);
		expect(old.nativeGlass).toBe(true);
		expect(appearanceSchema.parse({ nativeGlass: false }).nativeGlass).toBe(
			false,
		);
		expect(colorsOf(old).accent).toBe("#fe12ab");
	});

	it("saves, edits and restores named themes without losing the library or native preference", () => {
		const first = {
			id: "first",
			name: "First",
			accent: "#fa9876",
			background: "#eeeeee",
			glass: "#ffddcc",
		};
		const second = {
			...first,
			id: "second",
			name: "Second",
			accent: "#787878",
		};
		let state = storeTheme(
			{ ...DEFAULT_APPEARANCE, nativeGlass: true },
			first,
		);
		state = storeTheme(state, second);
		state = appearanceForPreset("tide", state);
		expect(state.savedThemes).toEqual([first, second]);
		expect(state.nativeGlass).toBe(true);
		state = selectSavedTheme(state, first);
		state = editColors(state, { accent: "#123456" });
		state = storeTheme(state, { ...first, ...colorsOf(state) });
		expect(state.savedThemes[0]?.accent).toBe("#123456");
		state = removeTheme(state, "first");
		expect(state.savedThemes).toEqual([second]);
		expect(state.activeThemeId).toBeNull();
		expect(colorsOf(state).accent).toBe("#123456");
	});

	it("discards invalid or duplicate saved entries independently", () => {
		const valid = {
			id: "one",
			name: "One",
			accent: "#ffffff",
			background: "#000000",
			glass: "#aaaaaa",
		};
		const state = appearanceSchema.parse({
			savedThemes: [valid, valid, { ...valid, id: "two", glass: "bad" }],
		});
		expect(state.savedThemes).toEqual([valid]);
	});
});
