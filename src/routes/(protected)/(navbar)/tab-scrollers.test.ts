import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The four tab roots must scroll the same way: each root list is its own
// scroller that rubber-bands at its edges without chaining the bounce to the
// page (the document itself never bounces, see :root in layout.css).
const TAB_ROOTS = {
	Browse: "src/routes/(protected)/(navbar)/(root)/+page.svelte",
	Activity: "src/routes/(protected)/(navbar)/interest/taps/TapsReceivedList.svelte",
	Inbox: "src/routes/(protected)/chat/ConversationsList.svelte",
	You: "src/routes/(protected)/(navbar)/settings/(me)/+page.svelte",
} as const;

const read = (path: string) => readFileSync(path, "utf8");

describe("tab root scrollers", () => {
	for (const [tab, path] of Object.entries(TAB_ROOTS)) {
		it(`${tab} scrolls vertically and contains its own rubber band`, () => {
			const source = read(path);
			const containsBounce =
				/\bpull-scroller\b/.test(source) ||
				/\boverflow-(y-)?auto\b[^"]*\boverscroll-contain\b/.test(source);
			expect(containsBounce, path).toBe(true);
		});
	}

	it("You no longer turns the rubber band off on its root list", () => {
		const source = read(TAB_ROOTS.You);
		const scroller = /data-slot="me-scroller"\s+class="([^"]+)"/.exec(source);
		expect(scroller?.[1]).toContain("overscroll-contain");
		expect(scroller?.[1]).not.toContain("overscroll-none");
	});

	it("the document itself never rubber-bands", () => {
		expect(read("src/layout.css")).toMatch(
			/:root,\s*body\s*\{[^}]*overscroll-behavior:\s*none/,
		);
	});
});
