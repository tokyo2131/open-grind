// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, describe, expect, it } from "vitest";

import QuickFilterButton from "./QuickFilterButton.svelte";
import QuickFilterToggle from "./QuickFilterToggle.svelte";

afterEach(cleanup);

const label = createRawSnippet(() => ({ render: () => "<span>Online</span>" }));

const classesOf = (element: Element) => new Set(element.className.split(/\s+/));

// Browse and Right Now put drawer buttons and on/off toggles side by side;
// a selected chip must look the same whichever kind it is, at rest and on
// hover (the Inbox keeps its own selected fill on purpose, see palette.ts).
describe("quick filter chips", () => {
	function selectedButton() {
		render(QuickFilterButton, {
			props: { active: true, onclick: () => {}, children: label },
		});
		return classesOf(screen.getByRole("button"));
	}

	function selectedToggle() {
		render(QuickFilterToggle, {
			props: { pressed: true, children: label },
		});
		const toggle = screen.getByRole("button");
		expect(toggle.getAttribute("data-state")).toBe("on");
		return classesOf(toggle);
	}

	it("share one size and corner", () => {
		const button = selectedButton();
		cleanup();
		const toggle = selectedToggle();
		for (const name of ["h-auto", "min-h-11", "py-1"]) {
			expect(button.has(name)).toBe(true);
			expect(toggle.has(name)).toBe(true);
		}
		expect(button.has("rounded-xl")).toBe(true);
		expect(toggle.has("first:rounded-l-xl")).toBe(true);
		expect(toggle.has("last:rounded-r-xl")).toBe(true);
	});

	it("fill the same when selected, at rest and on hover", () => {
		const button = selectedButton();
		cleanup();
		const toggle = selectedToggle();

		expect(button.has("bg-popover-foreground")).toBe(true);
		expect(button.has("text-popover")).toBe(true);
		expect(button.has("hover:bg-popover-foreground/85")).toBe(true);

		expect(toggle.has("data-[state=on]:bg-popover-foreground")).toBe(true);
		expect(toggle.has("data-[state=on]:text-popover")).toBe(true);
		expect(toggle.has("data-[state=on]:hover:bg-popover-foreground/85")).toBe(
			true,
		);
		expect(toggle.has("data-[state=on]:hover:text-popover")).toBe(true);
	});
});
