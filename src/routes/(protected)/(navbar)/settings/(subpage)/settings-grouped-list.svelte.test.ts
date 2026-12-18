// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/svelte";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Component } from "svelte";

import { runningOn } from "#lib/test/platform.ts";

vi.mock("#lib/api/settings/account.ts", () => ({ deleteAccount: vi.fn() }));
vi.mock("#lib/api/sign-out.ts", () => ({ signOut: vi.fn() }));
vi.mock("#lib/platform/disguise.svelte.ts", () => ({
	disguiseAvailable: () => false,
}));

import AccountPage from "./account/+page.svelte";
import SecurityPage from "./app/security/+page.svelte";

afterEach(cleanup);

const PAGES: Record<string, Component<Record<string, never>>> = {
	Account: AccountPage,
	Security: SecurityPage,
};

function listOf(container: HTMLElement) {
	const rows = container.querySelectorAll('[data-slot="item"]');
	expect(rows.length).toBeGreaterThan(1);
	const parents = new Set([...rows].map((row) => row.parentElement));
	expect(parents.size).toBe(1);
	return [...parents][0]!;
}

describe("settings list pages share the iOS grouped list", () => {
	it.each(Object.entries(PAGES))(
		"%s settings mark their rows as an iOS grouped list on iOS",
		(_name, Page) => {
			runningOn("ios");
			const { container } = render(Page);

			expect(listOf(container).hasAttribute("data-ios-list")).toBe(true);
		},
		60_000,
	);

	it.each(Object.entries(PAGES))(
		"%s settings keep their outlined rows elsewhere",
		(_name, Page) => {
			runningOn("android");
			const { container } = render(Page);

			expect(listOf(container).hasAttribute("data-ios-list")).toBe(false);
		},
		60_000,
	);

	it("styles the grouped list globally, outside any cascade layer, so it beats the outline utilities", () => {
		const css = readFileSync("src/layout.css", "utf8");
		const rule = css.lastIndexOf('[data-ios-list] > [data-slot="item"]');

		expect(rule).toBeGreaterThan(-1);
		const before = css.slice(0, rule);
		const opened = (before.match(/{/g) ?? []).length;
		const closed = (before.match(/}/g) ?? []).length;
		expect(opened).toBe(closed);
		expect(css.slice(rule)).toMatch(/border-width:\s*0 0 1px/);
		expect(css.slice(rule)).toMatch(/min-height:\s*48px/);
	});

	it.each(Object.entries(PAGES))(
		"%s settings give every row the same leading settings glyph",
		(_name, Page) => {
			runningOn("ios");
			const { container } = render(Page);
			const rows = [...container.querySelectorAll('[data-slot="item"]')];

			expect(rows.length).toBeGreaterThan(1);
			for (const row of rows) {
				expect(
					row.querySelector(
						'[data-slot="item-media"] svg.settings-glyph',
					),
				).not.toBeNull();
			}
		},
		60_000,
	);
});
