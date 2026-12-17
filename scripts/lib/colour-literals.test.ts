import { describe, expect, it } from "vitest";

import {
	chromaticHexLiterals,
	COLOUR_LITERAL_BASELINE,
	colourLiteralViolations,
} from "./colour-literals";
import { sourceFiles } from "./source-files";

const SCAN_TIMEOUT = 60_000;

describe("colour literals in components", () => {
	it("finds chromatic hex but not neutrals, fallbacks, entities or blocks", () => {
		expect(chromaticHexLiterals('<Icon color="#ffba20" />')).toEqual([
			"#ffba20",
		]);
		expect(
			chromaticHexLiterals("mask: linear-gradient(#000 50%, #fff)"),
		).toEqual([]);
		expect(
			chromaticHexLiterals("background: var(--fill, #abcdef);"),
		).toEqual([]);
		expect(chromaticHexLiterals("&#65533; {#each xs as x}{#if a}")).toEqual(
			[],
		);
	});

	it(
		"keep every component on theme tokens (baseline excepted)",
		() => {
			const files = sourceFiles();
			expect(colourLiteralViolations(files)).toEqual([]);
			for (const p of COLOUR_LITERAL_BASELINE) {
				const f = files.find((x) => x.path === p);
				expect(
					f && chromaticHexLiterals(f.text).length,
					p,
				).toBeGreaterThan(0);
			}
		},
		SCAN_TIMEOUT,
	);
});
