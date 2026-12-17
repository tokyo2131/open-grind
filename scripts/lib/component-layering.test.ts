import { describe, expect, it } from "vitest";

import {
	layeringViolations,
	routeArea,
	svelteImports,
} from "./component-layering";
import { sourceFiles } from "./source-files";

describe("component layering", () => {
	it("resolves relative and $routes imports and names route areas", () => {
		expect(
			svelteImports(
				"src/routes/(protected)/chat/a/A.svelte",
				'import B from "../b/B.svelte";',
			),
		).toEqual(["src/routes/(protected)/chat/b/B.svelte"]);
		expect(
			svelteImports(
				"src/lib/x.ts",
				'import C from "$routes/auth/C.svelte";',
			),
		).toEqual(["src/routes/auth/C.svelte"]);
		expect(
			routeArea("src/routes/(protected)/(navbar)/settings/x/Y.svelte"),
		).toBe("src/routes/(protected)/(navbar)/settings");
	});

	it("flags lib→routes and cross-area route imports", () => {
		expect(
			layeringViolations([
				{
					path: "src/lib/components/a/A.svelte",
					text: 'import X from "$routes/auth/X.svelte";',
				},
				{
					path: "src/routes/(protected)/chat/A.svelte",
					text: 'import P from "../(navbar)/settings/P.svelte";',
				},
				{
					path: "src/routes/(protected)/chat/B.svelte",
					text: 'import C from "./c/C.svelte";',
				},
			]),
		).toEqual([
			"src/lib/components/a/A.svelte -> src/routes/auth/X.svelte",
			"src/routes/(protected)/chat/A.svelte -> src/routes/(protected)/(navbar)/settings/P.svelte",
		]);
	});

	it("holds across the app: shared components live in src/lib", () => {
		expect(layeringViolations(sourceFiles())).toEqual([]);
	}, 60_000);
});
