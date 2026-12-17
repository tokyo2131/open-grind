import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Every loading placeholder shares one look: the muted fill, a pulse that
// stops under Reduce Motion, and data-slot="skeleton" so tests and styles can
// find it. Hand-rolled placeholders drifted (a stone-700 grid cell, an
// always-pulsing inline age) and read as different loaders screen to screen.
function svelteFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return svelteFiles(path);
		return path.endsWith(".svelte") ? [path] : [];
	});
}

const sources = [...svelteFiles("src/routes"), ...svelteFiles("src/lib")].map(
	(path) => ({ path, source: readFileSync(path, "utf8") }),
);

describe("loading placeholders", () => {
	it("never pulse without honouring Reduce Motion", () => {
		const offenders = sources
			.filter(({ source }) => /(?<![:\w-])animate-pulse\b/.test(source))
			.map(({ path }) => path);
		expect(offenders).toEqual([]);
	});

	it("use the shared muted fill rather than a hard-coded stone tone", () => {
		const grid = readFileSync(
			"src/routes/(protected)/(navbar)/(root)/GridCellSkeleton.svelte",
			"utf8",
		);
		expect(grid).toContain('data-slot="skeleton"');
		expect(grid).toContain("bg-muted");
		expect(grid).not.toMatch(/bg-stone-\d+/);
	});

	it("the Skeleton component pulses only when motion is allowed", () => {
		const skeleton = readFileSync(
			"src/lib/components/ui/skeleton/skeleton.svelte",
			"utf8",
		);
		expect(skeleton).toContain("motion-safe:animate-pulse rounded-2xl bg-muted");
	});
});
