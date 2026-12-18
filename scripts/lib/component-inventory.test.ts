import { describe, expect, it } from "vitest";

import { areaOf, classifyAreas, renderInventory } from "./component-inventory";

describe("component inventory", () => {
	it("groups files into component and route areas", () => {
		expect(areaOf("src/lib/components/ui/button/button.svelte")).toBe(
			"src/lib/components/ui",
		);
		expect(
			areaOf("src/routes/(protected)/(navbar)/browse/+page.svelte"),
		).toBe("src/routes/(protected)/(navbar)/browse");
		expect(areaOf("src/routes/auth/login/+page.svelte")).toBe(
			"src/routes/auth/login",
		);
	});

	it("marks areas inherited, mixed or Nightgilt and skips tests", () => {
		const areas = classifyAreas(
			[
				"src/lib/components/a/X.svelte",
				"src/lib/components/a/X.svelte.test.ts",
				"src/lib/components/b/Y.svelte",
				"src/lib/components/b/Z.ts",
			],
			new Set(["src/lib/components/b/Y.svelte"]),
		);
		expect(areas).toEqual([
			{ area: "src/lib/components/a", total: 1, changed: [] },
			{
				area: "src/lib/components/b",
				total: 2,
				changed: ["src/lib/components/b/Y.svelte"],
			},
		]);
		const md = renderInventory(areas, "abc");
		expect(md).toContain("| `src/lib/components/a` | 1 | 0 | inherited |");
		expect(md).toContain("| `src/lib/components/b` | 2 | 1 | mixed |");
		expect(md).toContain("1 of 3 component/route source files changed");
	});
});
