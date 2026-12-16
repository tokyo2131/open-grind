// @vitest-environment jsdom

import { readFileSync } from "node:fs";

import { cleanup, render } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

const { currentPage } = vi.hoisted(() => ({
	currentPage: {
		route: { id: "/(protected)/(navbar)/settings/(subpage)/app/privacy" },
		url: new URL("http://localhost/settings/app/privacy"),
	},
}));

vi.mock("$app/state", () => ({ page: currentPage }));
vi.mock("$app/navigation", () => ({
	afterNavigate: vi.fn(),
	beforeNavigate: vi.fn(),
	goto: vi.fn(),
}));

import SwitchField from "#lib/components/ui/switch-field/SwitchField.svelte";
import { resetPlatform, runningOn } from "#lib/test/platform.ts";
import SettingsSubpageLayout from "./+layout.svelte";

afterEach(() => {
	cleanup();
	resetPlatform();
});

const children = createRawSnippet(() => ({
	render: () => '<div data-slot="item" data-testid="row">Row</div>',
}));

function rowParent(): Element | null {
	return document.querySelector('[data-testid="row"]')?.parentElement ?? null;
}

describe("the settings subpage layout", () => {
	it("puts every settings subpage's top-level rows in the iOS grouped list on iOS", () => {
		runningOn("ios");
		render(SettingsSubpageLayout, { props: { children } as never });

		expect(rowParent()?.hasAttribute("data-ios-list")).toBe(true);
	});

	it("leaves the rows as they are elsewhere", () => {
		runningOn("android");
		render(SettingsSubpageLayout, { props: { children } as never });

		expect(rowParent()?.hasAttribute("data-ios-list")).toBe(false);
	});
});

describe("switch rows in the grouped list", () => {
	it("mark themselves so the grouped list can restyle them without a bordered card", () => {
		const { container } = render(SwitchField, {
			props: { title: "Reveal profile views", checked: false },
		});

		const field = container.querySelector("[data-switch-field]");
		expect(field).not.toBeNull();
		expect(field?.getAttribute("data-slot")).toBe("label");
	});

	it("are restyled by the same unlayered rule as the list rows", () => {
		const css = readFileSync("src/layout.css", "utf8");

		expect(css).toMatch(
			/\[data-ios-list\] > \[data-slot="item"\],\s*\[data-ios-list\] > \[data-switch-field\] \{[^}]*border-width:\s*0 0 1px/,
		);
	});
});
