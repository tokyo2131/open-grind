// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Profile } from "#lib/model/users/profiles.ts";

const { page } = vi.hoisted(() => ({
	page: {
		url: new URL("https://app.test/"),
		route: { id: "/(protected)/(navbar)/(browse)" },
	},
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("$app/state", () => ({ page }));
vi.mock("#lib/api/users/profiles.ts", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/api/users/profiles.ts")>()),
	getProfile: () =>
		Promise.resolve({ profileId: 1, medias: [] } as unknown as Profile),
}));
vi.mock("#lib/chat/conversations-context.svelte.ts", () => ({
	getOrCreateConversationsState: () => ({ hasUnread: false }),
}));
vi.mock("#lib/interest/taps-state.svelte.ts", () => ({
	getTapsState: () => ({ hasUnseen: false }),
}));

import { navLabelMode } from "#lib/platform/text-scale-tier.svelte.ts";
import { runningOn } from "#lib/test/platform.ts";
import NavBar from "./NavBar.svelte";

const root = document.documentElement;
const dock = () =>
	document.querySelector<HTMLElement>('[data-slot="navbar-dock"]')!;

afterEach(() => {
	cleanup();
	delete root.dataset.textScaleTier;
});

describe("§19 adaptive navigation labels", () => {
	it("keeps labels except at the accessibility sizes", () => {
		expect(navLabelMode("default")).toBe("stacked");
		expect(navLabelMode("large")).toBe("stacked");
		expect(navLabelMode("accessibility")).toBe("icon");
	});

	describe.each(["ios", "android"] as const)("on %s", (platform) => {
		beforeEach(() => runningOn(platform));

		it("goes icon-only at an accessibility size and back, keeping every tab's name", async () => {
			render(NavBar, { props: { ourProfileId: 1 } });
			expect(dock().dataset.labelMode).toBe("stacked");

			root.dataset.textScaleTier = "accessibility";
			await vi.waitFor(() =>
				expect(dock().dataset.labelMode).toBe("icon"),
			);
			expect(
				screen
					.getAllByRole("link")
					.map((link) => link.getAttribute("aria-label")),
			).toEqual(["Browse", "Activity", "Inbox", "You"]);

			root.dataset.textScaleTier = "large";
			await vi.waitFor(() =>
				expect(dock().dataset.labelMode).toBe("stacked"),
			);
			await tick();
		});
	});
});
