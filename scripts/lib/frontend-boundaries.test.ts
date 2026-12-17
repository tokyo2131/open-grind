import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
	boundaryViolations,
	isPresentation,
	TAURI_IMPORT,
	TAURI_IN_PRESENTATION_BASELINE,
} from "./frontend-boundaries";
import { repoRoot, sourceFiles } from "./source-files";

// Reading every source file can take several seconds on a loaded machine.
const SCAN_TIMEOUT = 60_000;
let scanned: ReturnType<typeof sourceFiles> | undefined;
const files = () => (scanned ??= sourceFiles());

describe("frontend/backend boundary", () => {
	it("recognises static and dynamic Tauri imports in presentation files", () => {
		expect(
			TAURI_IMPORT.test(
				'import { listen } from "@tauri-apps/api/event";',
			),
		).toBe(true);
		expect(
			TAURI_IMPORT.test(
				'await import("@tauri-apps/plugin-clipboard-manager")',
			),
		).toBe(true);
		expect(
			TAURI_IMPORT.test(
				'import { x } from "#lib/platform/clipboard.ts";',
			),
		).toBe(false);
		expect(isPresentation("src/lib/components/a/A.svelte")).toBe(true);
		expect(isPresentation("src/routes/x/helper.ts")).toBe(true);
		expect(isPresentation("src/lib/platform/x.ts")).toBe(false);
		expect(
			boundaryViolations(
				[
					{
						path: "src/routes/New.svelte",
						text: 'from "@tauri-apps/api/core"',
					},
				],
				[],
			),
		).toEqual(["src/routes/New.svelte"]);
	});

	it(
		"gains no new direct Tauri imports in presentation code",
		() => {
			expect(boundaryViolations(files())).toEqual([]);
		},
		SCAN_TIMEOUT,
	);

	it(
		"keeps the baseline honest: every listed file exists and still imports Tauri",
		() => {
			for (const p of TAURI_IN_PRESENTATION_BASELINE) {
				expect(existsSync(path.join(repoRoot, p)), p).toBe(true);
				expect(
					TAURI_IMPORT.test(files().find((f) => f.path === p)!.text),
					p,
				).toBe(true);
			}
		},
		SCAN_TIMEOUT,
	);
});
