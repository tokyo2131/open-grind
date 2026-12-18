// @vitest-environment jsdom

import { afterEach, expect, it, vi } from "vitest";

import {
	applyAppearance,
	colorsOf,
	DEFAULT_APPEARANCE,
	storeTheme,
	themeTokens,
} from "./appearance";
import { effectiveAppearance, watchSystemAppearance } from "./appearance-mode";
import { contrast } from "./contrast";

afterEach(() => {
	vi.unstubAllGlobals();
	document.documentElement.removeAttribute("style");
	document.body.classList.remove("dark");
});

const palette = storeTheme(DEFAULT_APPEARANCE, {
	id: "stored",
	name: "Stored theme",
	background: "#abcedf",
	accent: "#123456",
	glass: "#fedcba",
});

it.each(["light", "dark"] as const)(
	"renders a readable %s presentation without changing the selected or saved palette",
	(mode) => {
		const colors = effectiveAppearance(palette, mode);
		applyAppearance(colors);
		expect(document.documentElement.style.colorScheme).toBe(mode);
		expect(document.body.classList.contains("dark")).toBe(mode === "dark");
		const tokens = themeTokens(colorsOf(colors));
		expect(
			contrast(tokens["--foreground"]!, tokens["--background"]!),
		).toBeGreaterThanOrEqual(4.5);
		expect(
			contrast(tokens["--dock-accent"]!, tokens["--glass-surface"]!),
		).toBeGreaterThanOrEqual(4.5);
		expect(colors.activeThemeId).toBe("stored");
		expect(colors.savedThemes).toEqual(palette.savedThemes);
		expect(effectiveAppearance(palette, "palette")).toBe(palette);
	},
);

it("follows a system theme flip live and stops listening when leaving System", () => {
	const query = Object.assign(new EventTarget(), { matches: false });
	const matchMedia = vi.fn(() => query);
	vi.stubGlobal("matchMedia", matchMedia);
	const release = watchSystemAppearance((dark) =>
		applyAppearance(effectiveAppearance(palette, "system", dark)),
	);
	expect(matchMedia).toHaveBeenCalledWith("(prefers-color-scheme: dark)");
	expect(document.documentElement.style.colorScheme).toBe("light");
	query.matches = true;
	query.dispatchEvent(new Event("change"));
	expect(document.documentElement.style.colorScheme).toBe("dark");
	release();
	query.matches = false;
	query.dispatchEvent(new Event("change"));
	expect(document.documentElement.style.colorScheme).toBe("dark");
});
