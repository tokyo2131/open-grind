// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

import FilterBoolean from "./FilterBoolean.svelte";

const root = document.documentElement;
const text = (value: string) =>
	createRawSnippet(() => ({ render: () => `<span>${value}</span>` }));

afterEach(() => {
	cleanup();
	delete root.dataset.textScaleTier;
});

function renderFilter() {
	const { container } = render(FilterBoolean, {
		props: {
			id: "age",
			checked: true,
			children: text("Age"),
			endAdornment: text("18 – 99+ years"),
		},
	});
	return {
		field: () =>
			container.querySelector<HTMLElement>('[data-slot="filter-field"]')!,
		end: () =>
			container.querySelector<HTMLElement>(
				'[data-slot="filter-end-adornment"]',
			)!,
	};
}

describe("§19 adaptive filter controls", () => {
	it("keeps the value inline and truncated at normal sizes", () => {
		const { field, end } = renderFilter();
		expect(field().dataset.layout).toBe("inline");
		expect(field().classList).not.toContain("flex-wrap");
		expect(end().classList).toContain("truncate");
	});

	it("wraps the value under the label at accessibility sizes instead of clipping it", () => {
		root.dataset.textScaleTier = "accessibility";
		const { field, end } = renderFilter();
		expect(field().dataset.layout).toBe("stacked");
		expect(field().classList).toContain("flex-wrap");
		expect(end().classList).not.toContain("truncate");
		expect(end().classList).toContain("whitespace-normal");
		expect(end().textContent).toContain("18 – 99+ years");
		expect(
			end().compareDocumentPosition(
				field().querySelector('[data-slot="switch"]')!,
			) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("follows a text size change while open", async () => {
		const { field, end } = renderFilter();
		root.dataset.textScaleTier = "accessibility";
		await vi.waitFor(() => expect(field().dataset.layout).toBe("stacked"));
		expect(end().classList).toContain("whitespace-normal");
		root.dataset.textScaleTier = "default";
		await vi.waitFor(() => expect(field().dataset.layout).toBe("inline"));
	});
});
