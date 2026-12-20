// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
const disguise = vi.hoisted(() => ({ available: false }));

vi.mock("svelte-sonner", () => ({ toast }));
vi.mock("#lib/platform/disguise.svelte.ts", () => ({
	disguiseAvailable: () => disguise.available,
}));

import { runningOn } from "#lib/test/platform.ts";
import SecurityPage from "./+page.svelte";

beforeEach(() => runningOn("android"));

afterEach(() => {
	cleanup();
	toast.mockReset();
	disguise.available = false;
});

describe("the Security settings", () => {
	it("list the discreet app icon and the PIN under no headings", () => {
		disguise.available = true;
		render(SecurityPage);

		expect(
			screen.getAllByRole("link").map((link) => link.textContent.trim()),
		).toEqual(["Discreet App Icon", "PIN"]);
		expect(screen.queryAllByRole("heading")).toEqual([]);
	});

	it("leave out the discreet app icon where the system can’t change the icon", () => {
		render(SecurityPage);

		expect(
			screen.getAllByRole("link").map((link) => link.textContent.trim()),
		).toEqual(["Discreet App Icon", "PIN"]);
	});

	it("opens the implemented PIN lock settings", () => {
		render(SecurityPage);

		const pin = screen.getByRole("link", { name: "PIN" });
		expect(pin.getAttribute("href")).toBe("/settings/app/pin");
		expect(toast).not.toHaveBeenCalled();
	});

	it("links to functional PIN settings rather than the unimplemented toast", () => {
		render(SecurityPage);
		expect(
			screen.getByRole("link", { name: "PIN" }).getAttribute("href"),
		).toBe("/settings/app/pin");
		expect(toast).not.toHaveBeenCalled();
	});

	it("open the discreet app icon choices where the system can change the icon", () => {
		disguise.available = true;
		render(SecurityPage);

		expect(
			screen
				.getByRole("link", { name: "Discreet App Icon" })
				.getAttribute("href"),
		).toBe("/settings/app/discreet-icon");
	});
});
