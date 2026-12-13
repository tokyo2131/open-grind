// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

const { select } = vi.hoisted(() => ({ select: vi.fn() }));

vi.mock("$app/state", () => ({
	page: { url: new URL("https://app.test/settings/app/discreet-icon") },
}));
vi.mock("#lib/platform/os.ts", () => ({ currentPlatform: () => "ios" }));
vi.mock("#lib/platform/disguise.svelte.ts", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("#lib/platform/disguise.svelte.ts")
	>()),
	currentDisguise: () => "original",
	disguisePresets: () => [{ id: "hook-app", name: "Hook App" }],
	disguiseRenameNeedsAdmin: () => false,
	selectDisguise: select,
}));

import DiscreetIconPage from "./+page.svelte";

afterEach(() => {
	cleanup();
	select.mockReset();
});

describe("iOS discreet icons", () => {
	it("applies the icon immediately and says the name cannot change", async () => {
		select.mockResolvedValue(undefined);
		render(DiscreetIconPage, {
			props: {
				data: {
					ourProfileId: 1,
					previews: { original: "", "hook-app": "" },
				},
				params: {},
			},
		});

		expect(screen.getByText(/iOS changes the icon only/)).toBeTruthy();

		await fireEvent.click(screen.getByRole("button", { name: "Hook App" }));

		expect(select).toHaveBeenCalledWith("hook-app", { resume: null });
		expect(screen.queryByRole("alertdialog")).toBeNull();
	});
});
