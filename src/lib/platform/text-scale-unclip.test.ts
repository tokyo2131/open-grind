// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { textScaleTier } from "./system-text-size.ts";

const css = readFileSync(new URL("../../layout.css", import.meta.url), "utf8");

describe("§19 clipped controls at large Dynamic Type", () => {
	it.each([
		[0.8, "default"],
		[1, "default"],
		[1.18, "default"],
		[1.2, "large"],
		[1.35, "large"],
		[1.6, "accessibility"],
		[3.1, "accessibility"],
		[Number.NaN, "default"],
	] as const)("scale %s is the %s tier", (scale, tier) => {
		expect(textScaleTier(scale)).toBe(tier);
	});

	it("lets single-line controls wrap instead of clipping in the larger tiers", () => {
		const block = css.slice(css.indexOf("§19 Clipped interface elements"));
		for (const tier of ["large", "accessibility"]) {
			expect(block).toContain(`:root[data-text-scale-tier="${tier}"]`);
		}
		for (const slot of ["button", "tabs-trigger", "toggle", "badge"]) {
			expect(block).toContain(`[data-slot="${slot}"]`);
		}
		expect(block).toMatch(/white-space:\s*normal/);
		expect(block).toMatch(/height:\s*auto/);
	});
});
