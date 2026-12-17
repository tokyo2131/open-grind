// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { goto } from "$app/navigation";
import { createRawSnippet } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("$app/state", () => ({
	page: { url: new URL("http://localhost/interest/taps") },
}));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("./InterestPager.svelte", () => ({ default: () => {} }));

import { PSEUDO_MESSAGE } from "#lib/i18n/fixtures/pseudo-message.ts";
import { setLocale, SOURCE_LOCALE } from "#lib/i18n/index.ts";
import { resetPlatform, runningOn } from "#lib/test/platform.ts";
import InterestLayout from "./+layout.svelte";

beforeEach(() => runningOn("android"));

afterEach(async () => {
	cleanup();
	resetPlatform();
	vi.mocked(goto).mockClear();
	await setLocale({ locale: SOURCE_LOCALE });
});

function renderLayout() {
	render(InterestLayout, {
		props: {
			data: { ourProfileId: 1 },
			params: {},
			children: createRawSnippet(() => ({
				render: () => "<span></span>",
			})),
		},
	});
}

function tabNames() {
	return {
		navigation: screen.getByRole("navigation").getAttribute("aria-label"),
		tabs: screen.getAllByRole("tab").map((tab) => tab.textContent.trim()),
	};
}

describe("Interest layout", () => {
	it("names the interest navigation and its tabs", () => {
		renderLayout();

		expect(tabNames()).toEqual({
			navigation: "Interest",
			tabs: ["Views", "Taps"],
		});
	});

	it("renames the navigation and its tabs when the locale changes", async () => {
		renderLayout();

		await setLocale({ locale: "en-XA" });

		const { navigation, tabs } = tabNames();
		expect(navigation).toMatch(PSEUDO_MESSAGE);
		expect(tabs).toHaveLength(2);
		for (const tab of tabs) expect(tab).toMatch(PSEUDO_MESSAGE);
	});

	it("selects the routed tab, keeps its link, and makes it the only Tab stop", () => {
		renderLayout();

		expect(
			screen
				.getAllByRole("tab")
				.map((tab) => ({
					href: tab.getAttribute("href"),
					selected: tab.getAttribute("aria-selected"),
					tabindex: tab.getAttribute("tabindex"),
					controls: Boolean(tab.getAttribute("aria-controls")),
				})),
		).toEqual([
			{
				href: "/interest/views",
				selected: "false",
				tabindex: "-1",
				controls: true,
			},
			{
				href: "/interest/taps",
				selected: "true",
				tabindex: "0",
				controls: true,
			},
		]);
	});

	it("switches with one replace on Enter and on a plain click, and leaves a modified click to the browser", async () => {
		renderLayout();
		const views = screen.getByRole("tab", { name: "Views" });

		const clicksPrevented: boolean[] = [];
		const record = (event: MouseEvent) => {
			clicksPrevented.push(event.defaultPrevented);
			event.preventDefault();
		};
		window.addEventListener("click", record);

		await fireEvent.keyDown(views, { key: "Enter" });
		await fireEvent.click(views);
		await fireEvent.click(views, { ctrlKey: true });
		window.removeEventListener("click", record);

		expect(vi.mocked(goto).mock.calls).toEqual([
			["/interest/views", { replace: true, reset: false }],
			["/interest/views", { replace: true, reset: false }],
		]);
		expect(clicksPrevented).toEqual([true, false]);
	});
});

describe("Interest tab highlight", () => {
	it("is positioned against the tab row, not the whole header with the Right Now link", () => {
		renderLayout();
		const chip = document.querySelector<HTMLElement>(
			'[data-slot="interest-tab-chip"]',
		);
		expect(chip).not.toBeNull();
		let containing = chip?.parentElement ?? null;
		while (
			containing &&
			!/(^|\s)(relative|absolute|fixed|sticky)(\s|$)/.test(
				containing.className,
			)
		)
			containing = containing.parentElement;
		expect(containing?.getAttribute("role")).toBe("tablist");
		expect(
			containing?.contains(
				screen.getByRole("link", { name: "Right Now" }),
			),
		).toBe(false);
	});
});

describe("Interest header clearance fallback", () => {
	it("covers the safe area, the Right Now row and the tab row before the header is measured", async () => {
		const { default: source } = await import("./+layout.svelte?raw");
		const fallback = /--interest-header-clearance:\s*calc\(([^;]*)\);/.exec(
			source,
		)?.[1];
		expect(fallback).toBeDefined();
		expect(fallback).toContain("var(--safe-area-top");
		expect(fallback).toContain("var(--control-growth");
		const rem = Number(/([\d.]+)rem/.exec(fallback ?? "")?.[1]);
		// pt-fixed-header 1rem + min-h-11 2.75rem + mb-1 0.25rem + h-9 2.25rem + pb-2 0.5rem
		expect(rem).toBeGreaterThanOrEqual(6.75);
	});
});

describe("Interest footer clearance", () => {
	it("clears the nav plus the floating scroll-to-top chip in both panes", async () => {
		const { default: layout } = await import("./+layout.svelte?raw");
		const footer = /--interest-footer-clearance:\s*calc\(([^;]*)\);/.exec(
			layout,
		)?.[1];
		expect(footer).toContain("var(--nav-clear)");
		expect(footer).toContain("var(--safe-area-bottom");
		// ScrollJumpButton icon-lg is size-10 (2.5rem); leave breathing room.
		expect(Number(/([\d.]+)rem/.exec(footer ?? "")?.[1])).toBeGreaterThan(2.5);

		const panes = await Promise.all([
			import("./views/ViewsGrid.svelte?raw"),
			import("./taps/TapsReceivedList.svelte?raw"),
		]);
		for (const { default: pane } of panes) {
			expect(pane).toContain("pb-(--interest-footer-clearance)");
			expect(pane).toContain("scroll-pb-(--interest-footer-clearance)");
			expect(pane).not.toMatch(/\bpb-nav-clear\b/);
		}
	});
});

describe("Activity header layout", () => {
	it("styles the switch to Right Now like the Right Now header's switch back to Interest", async () => {
		renderLayout();
		const link = screen.getByRole("link", { name: "Right Now" });
		expect(link.dataset.slot).toBe("activity-section-switch");

		const { default: rightNow } = await import(
			"../right-now/top-bar/QuickFilters.svelte?raw"
		);
		const other = /data-slot="activity-section-switch"\s*class="([^"]*)"/.exec(
			rightNow,
		)?.[1];
		expect(other).toBeDefined();
		for (const name of other!.split(/\s+/))
			expect(link.classList).toContain(name);
	});
});
