import { describe, expect, it } from "vitest";

import {
	OVERSIZE_BASELINE,
	oversizeScripts,
	SCRIPT_LINE_CAP,
	scriptLines,
} from "./script-size";
import { sourceFiles } from "./source-files";

const SCAN_TIMEOUT = 60_000;

describe("svelte script size", () => {
	it("counts non-blank lines across every script block", () => {
		expect(
			scriptLines(
				'<script module lang="ts">\n\tconst a = 1;\n\n</script>\n<p>x</p>\n<script lang="ts">\n\tlet b = 2;\n\tlet c = 3;\n</script>',
			),
		).toBe(3);
		expect(scriptLines("<p>no script</p>")).toBe(0);
	});

	it("flags a new file over the cap", () => {
		const big = `<script>\n${"x;\n".repeat(SCRIPT_LINE_CAP + 1)}</script>`;
		expect(
			oversizeScripts([{ path: "src/New.svelte", text: big }]),
		).toEqual([{ path: "src/New.svelte", lines: SCRIPT_LINE_CAP + 1 }]);
	});

	it(
		"keeps presentation components from growing more logic",
		() => {
			const files = sourceFiles();
			expect(oversizeScripts(files)).toEqual([]);
			for (const p of OVERSIZE_BASELINE)
				expect(
					files.some((f) => f.path === p),
					p,
				).toBe(true);
		},
		SCAN_TIMEOUT,
	);
});
