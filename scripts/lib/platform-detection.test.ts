import { describe, expect, it } from "vitest";

import { RAW_PLATFORM_SNIFF, sniffViolations } from "./platform-detection";
import { sourceFiles } from "./source-files";

describe("platform detection", () => {
	it("spots user-agent and navigator.platform sniffing", () => {
		expect(
			RAW_PLATFORM_SNIFF.test(
				"if (navigator.userAgent.includes('iPhone'))",
			),
		).toBe(true);
		expect(
			RAW_PLATFORM_SNIFF.test("navigator.platform === 'MacIntel'"),
		).toBe(true);
		expect(RAW_PLATFORM_SNIFF.test("looksLikeIos()")).toBe(false);
		expect(
			sniffViolations([
				{ path: "src/lib/platform/os.ts", text: "navigator.platform" },
				{ path: "src/routes/X.svelte", text: "navigator.userAgent" },
			]),
		).toEqual(["src/routes/X.svelte"]);
	});

	it("goes only through src/lib/platform everywhere else", () => {
		expect(sniffViolations(sourceFiles())).toEqual([]);
	}, 60_000);
});
