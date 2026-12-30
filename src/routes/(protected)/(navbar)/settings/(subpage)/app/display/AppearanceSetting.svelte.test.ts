// @vitest-environment jsdom

import { encode } from "@msgpack/msgpack";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import {
	preferencesSnapshot,
	setPreferences,
} from "#lib/app-data/preferences.svelte.ts";
import { resetPlatform, runningOn } from "#lib/test/platform.ts";
import { DEFAULT_APPEARANCE, storeTheme } from "#lib/theme/appearance.ts";
import AppearanceSetting from "./AppearanceSetting.svelte";

const { write } = vi.hoisted(() => ({ write: vi.fn() }));

vi.mock("#lib/app-data/index.ts", () => ({
	existsAppDataFile: () => Promise.resolve(true),
	readAppDataFile: () => Promise.resolve(encode({})),
	writeAppDataFileAtomic: write,
}));

const originalTheme = {
	id: "saved",
	name: "Original theme",
	accent: "#abc123",
	background: "#102030",
	glass: "#f0f0f0",
};
const initial = storeTheme(DEFAULT_APPEARANCE, originalTheme);

beforeEach(async () => {
	runningOn("linux");
	write.mockReset().mockResolvedValue(undefined);
	await setPreferences({
		appearance: initial,
		appearanceMode: "palette",
		units: "metric",
	});
});

afterEach(() => {
	cleanup();
	resetPlatform();
});

async function saveRename() {
	await fireEvent.input(screen.getByLabelText("Theme name"), {
		target: { value: "Updated theme" },
	});
	await fireEvent.click(
		screen.getByRole("button", { name: "Update and apply" }),
	);
	await screen.findByText("Theme applied.");
}

const undo = () =>
	screen.getByRole<HTMLButtonElement>("button", {
		name: "Undo last theme change",
	});

it("restores the last palette edit without touching current glass, mode, or units", async () => {
	render(AppearanceSetting);
	await saveRename();
	expect(preferencesSnapshot().appearance.savedThemes[0]?.name).toBe(
		"Updated theme",
	);

	await setPreferences({
		appearance: { ...preferencesSnapshot().appearance, nativeGlass: false },
		appearanceMode: "system",
		units: "imperial",
	});
	await fireEvent.click(undo());

	await screen.findByText("Theme change undone.");
	expect(preferencesSnapshot()).toMatchObject({
		appearance: { ...initial, nativeGlass: false },
		appearanceMode: "system",
		units: "imperial",
	});
	expect(
		screen.queryByRole("button", { name: "Undo last theme change" }),
	).toBeNull();
});

it("undoes a confirmed deletion, restoring the entry and its selection", async () => {
	render(AppearanceSetting);
	await fireEvent.click(screen.getByRole("button", { name: "Delete" }));
	await fireEvent.click(
		screen.getByRole("button", { name: "Confirm delete" }),
	);
	await screen.findByText("Theme applied.");
	expect(preferencesSnapshot().appearance.savedThemes).toEqual([]);
	expect(preferencesSnapshot().appearance.activeThemeId).toBeNull();

	await fireEvent.click(undo());

	await screen.findByText("Theme change undone.");
	expect(preferencesSnapshot().appearance).toEqual(initial);
	expect(
		screen
			.getByRole("button", { name: originalTheme.name })
			.getAttribute("aria-pressed"),
	).toBe("true");
});

it("keeps a failed undo available for retry and never publishes the failed write", async () => {
	render(AppearanceSetting);
	await saveRename();
	const updated = preferencesSnapshot().appearance;
	write.mockRejectedValueOnce(new Error("disk full"));

	await fireEvent.click(undo());

	expect((await screen.findByRole("alert")).textContent).toContain(
		"Could not undo",
	);
	expect(preferencesSnapshot().appearance).toEqual(updated);
	expect(undo().disabled).toBe(false);

	await fireEvent.click(undo());

	await screen.findByText("Theme change undone.");
	expect(preferencesSnapshot().appearance).toEqual(initial);
});

it("does not offer an undo for an unsuccessful save", async () => {
	render(AppearanceSetting);
	await fireEvent.click(screen.getByRole("button", { name: "Delete" }));
	write.mockRejectedValueOnce(new Error("disk full"));
	await fireEvent.click(
		screen.getByRole("button", { name: "Confirm delete" }),
	);

	expect((await screen.findByRole("alert")).textContent).toContain(
		"Could not save",
	);
	expect(preferencesSnapshot().appearance).toEqual(initial);
	expect(
		screen.queryByRole("button", { name: "Undo last theme change" }),
	).toBeNull();
});

it("does not overwrite a newer queued palette change", async () => {
	render(AppearanceSetting);
	await saveRename();
	const changed = storeTheme(preferencesSnapshot().appearance, {
		...originalTheme,
		name: "Newer change",
	});
	const inProgress = Promise.withResolvers<void>();
	write.mockReturnValueOnce(inProgress.promise);
	const external = setPreferences({ appearance: changed });

	await fireEvent.click(undo());
	inProgress.resolve();
	await external;

	expect((await screen.findByRole("alert")).textContent).toContain(
		"The newer theme was kept",
	);
	expect(preferencesSnapshot().appearance).toEqual(changed);
	expect(
		screen.queryByRole("button", { name: "Undo last theme change" }),
	).toBeNull();
});

it.each(["account changes", "screen reloads"] as const)(
	"drops the undo when the %s",
	async (reason) => {
		const view = render(AppearanceSetting);
		await saveRename();
		expect(undo().disabled).toBe(false);
		if (reason === "account changes") clearAccountCaches();
		else {
			view.unmount();
			render(AppearanceSetting);
		}
		await waitFor(() =>
			expect(
				screen.queryByRole("button", {
					name: "Undo last theme change",
				}),
			).toBeNull(),
		);
	},
);

it("renames the active theme and keeps its identifier", async () => {
	render(AppearanceSetting);
	await saveRename();
	expect(preferencesSnapshot().appearance.savedThemes).toEqual([
		{ ...originalTheme, name: "Updated theme" },
	]);
	expect(preferencesSnapshot().appearance.activeThemeId).toBe(
		originalTheme.id,
	);
});

it("saves a copy without rewriting the original theme", async () => {
	render(AppearanceSetting);
	await fireEvent.input(screen.getByLabelText("Theme name"), {
		target: { value: "Copied theme" },
	});
	await fireEvent.click(
		screen.getByRole("button", { name: "Save and apply a copy" }),
	);
	await screen.findByText("Theme applied.");
	const saved = preferencesSnapshot().appearance.savedThemes;
	expect(saved).toHaveLength(2);
	expect(saved[0]).toEqual(originalTheme);
	expect(saved[1]?.name).toBe("Copied theme");
	expect(preferencesSnapshot().appearance.activeThemeId).toBe(saved[1]?.id);
});

it("discards unsaved colour edits and restores the saved palette", async () => {
	render(AppearanceSetting);
	await fireEvent.click(screen.getByText("Customize colours"));
	await fireEvent.input(screen.getByLabelText("Accent"), {
		target: { value: "#112233" },
	});
	expect(
		screen.getByRole("button", { name: "Discard changes" }),
	).toBeTruthy();
	await fireEvent.click(
		screen.getByRole("button", { name: "Discard changes" }),
	);
	expect(preferencesSnapshot().appearance).toEqual(initial);
	expect(
		screen.queryByRole("button", { name: "Discard changes" }),
	).toBeNull();
});

it("falls back to the remaining custom colours after deleting the active theme", async () => {
	render(AppearanceSetting);
	await fireEvent.click(screen.getByRole("button", { name: "Delete" }));
	await fireEvent.click(
		screen.getByRole("button", { name: "Confirm delete" }),
	);
	await screen.findByText("Theme applied.");
	expect(preferencesSnapshot().appearance).toMatchObject({
		preset: "custom",
		accent: originalTheme.accent,
		background: originalTheme.background,
		glass: originalTheme.glass,
		activeThemeId: null,
		savedThemes: [],
	});
});

it("disables undo after a newer palette is already saved", async () => {
	render(AppearanceSetting);
	await saveRename();
	await setPreferences({
		appearance: storeTheme(preferencesSnapshot().appearance, {
			...originalTheme,
			name: "Saved elsewhere",
		}),
	});

	await waitFor(() => expect(undo().disabled).toBe(true));
	expect(preferencesSnapshot().appearance.savedThemes[0]?.name).toBe(
		"Saved elsewhere",
	);
});

it("keeps background and glass edits in the draft until they are applied", async () => {
	render(AppearanceSetting);
	await fireEvent.click(screen.getByText("Customize colours"));
	const writesBeforeEdit = write.mock.calls.length;
	await fireEvent.input(screen.getByLabelText("Background"), {
		target: { value: "#204060" },
	});
	await fireEvent.input(screen.getByLabelText("Glass"), {
		target: { value: "#abcdef" },
	});

	expect(preferencesSnapshot().appearance.background).toBe(
		originalTheme.background,
	);
	expect(preferencesSnapshot().appearance.glass).toBe(originalTheme.glass);
	expect(write.mock.calls.length).toBe(writesBeforeEdit);

	await fireEvent.click(screen.getByRole("button", { name: "Apply theme" }));
	await screen.findByText("Theme applied.");
	expect(preferencesSnapshot().appearance).toMatchObject({
		background: "#204060",
		glass: "#abcdef",
		accent: originalTheme.accent,
	});
});
