// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/svelte";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

import GridCellSkeleton from "./GridCellSkeleton.svelte";

vi.stubGlobal(
	"IntersectionObserver",
	class {
		observe() {}
		unobserve() {}
		disconnect() {}
	},
);

afterEach(cleanup);

const source = (relative: string) =>
	readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

// The skeleton → card swap must not move anything: both have to be a
// square cell with no padding, margin or border of their own, so the grid
// row height is the column width whether a tile is loading or loaded.
describe("browse loading states keep the tile's geometry", () => {
	it("draws the skeleton as a bare square cell", () => {
		const { container } = render(GridCellSkeleton);
		const cell = container.firstElementChild;
		const classes = cell?.className.split(/\s+/) ?? [];
		expect(classes).toContain("aspect-square");
		expect(
			classes.filter((name) =>
				/^(p|m|border|h|w|size)[a-z]?-/.test(name),
			),
		).toEqual([]);
	});

	it("draws the loaded browse card as the same square with no box offsets", () => {
		const card = source(
			"../../../../lib/components/profile/ProfileMiniCard.svelte",
		);
		const roots = card.match(
			/"@container relative flex aspect-square[^"]*"/g,
		);
		expect(roots?.length).toBeGreaterThan(0);
		for (const root of roots ?? []) {
			expect(root).not.toMatch(/\b(p|m|border)[xytblr]?-\d/);
		}
		const wrapper = source("./GridProfileMiniCard.svelte");
		expect(wrapper).toMatch(
			/<a href="\/profile\/\{id\}"[^>]*class="overflow-hidden"/,
		);
	});

	it("keeps the grid's own cell aspect square", () => {
		expect(source("../../../../layout.css")).toMatch(
			/\.photo-grid \{[\s\S]*?--photo-grid-aspect: 1 \/ 1;/,
		);
	});
});
