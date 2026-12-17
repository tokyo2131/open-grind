// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { save } = vi.hoisted(() => ({ save: vi.fn() }));
let schedule = $state<{ startMinute: number; endMinute: number } | null>(null);
vi.mock("#lib/app-data/preferences.svelte.ts", () => ({
	preferencesLoaded: () => true,
	preferencesSnapshot: () => ({ quietHours: schedule }),
	setPreferences: save,
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import QuietHours from "./QuietHours.svelte";

beforeEach(() => {
	schedule = null;
	save.mockReset().mockImplementation(({ quietHours }, guard) => {
		if (!guard()) throw Error("obsolete");
		schedule = quietHours;
		return Promise.resolve();
	});
});
afterEach(cleanup);

describe("quiet hours settings", () => {
	it("has no default rule and only schedules a pause when saved", async () => {
		render(QuietHours);
		expect(save).not.toHaveBeenCalled();
		await fireEvent.click(
			screen.getByRole("button", { name: "Set quiet hours" }),
		);
		expect(save).not.toHaveBeenCalled();
		await fireEvent.input(screen.getByLabelText("Start time"), {
			target: { value: "21:15" },
		});
		await fireEvent.input(screen.getByLabelText("End time"), {
			target: { value: "06:00" },
		});
		await fireEvent.click(
			screen.getByRole("button", { name: "Save quiet hours" }),
		);
		expect(save).toHaveBeenCalledExactlyOnceWith(
			{ quietHours: { startMinute: 1275, endMinute: 360 } },
			expect.any(Function),
		);
		expect(
			await screen.findByText(/Every day, 21:15 to 06:00/),
		).toBeTruthy();
	});

	it("rejects an equal window and clears old editing controls on account replacement", async () => {
		render(QuietHours);
		await fireEvent.click(
			screen.getByRole("button", { name: "Set quiet hours" }),
		);
		await fireEvent.input(screen.getByLabelText("Start time"), {
			target: { value: "07:00" },
		});
		const old = screen.getByRole("button", { name: "Save quiet hours" });
		expect(old).toHaveProperty("disabled", true);
		clearAccountCaches();
		await fireEvent.click(old);
		expect(save).not.toHaveBeenCalled();
		expect(screen.queryByLabelText("Start time")).toBeNull();
	});
});
