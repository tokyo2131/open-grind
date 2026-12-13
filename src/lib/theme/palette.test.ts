import { describe, expect, it } from "vitest";

import { contrast } from "./contrast";
import { themeTokens } from "./palette";

describe("custom palette contrast", () => {
	it("keeps theme-managed text readable against its assigned solid surfaces", () => {
		const shades = ["#000000", "#ffffff", "#777777", "#f5c451", "#293e4f", "#8b00ff", "#00ff00"];
		for (const background of shades) for (const accent of shades) for (const glass of shades) {
			const tokens = themeTokens({ background, accent, glass });
			for (const [text, surface] of [
				["--foreground", "--background"], ["--card-foreground", "--card"], ["--primary-foreground", "--primary"],
				["--muted-foreground", "--background"], ["--muted-foreground", "--secondary"], ["--dock-foreground", "--glass-surface"],
				["--dock-accent", "--dock-active"], ["--accent-text", "--card"], ["--destructive", "--card"],
			]) expect(contrast(tokens[text!]!, tokens[surface!]!)).toBeGreaterThanOrEqual(4.5);
		}
	});
});
