// @vitest-environment jsdom

import { describe, expect, it } from "vitest";

import {
	appearanceForPreset,
	appearanceSchema,
	applyAppearance,
	colorsOf,
	DEFAULT_APPEARANCE,
	foregroundFor,
} from "./appearance";

describe("appearance themes", () => {
	it("starts on Nightgilt when nothing is stored", () => {
		expect(appearanceSchema.parse(undefined)).toEqual(DEFAULT_APPEARANCE);
		expect(colorsOf(DEFAULT_APPEARANCE).accent).toBe("#f5c451");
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
});
