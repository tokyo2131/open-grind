// @vitest-environment jsdom

import { encode } from "@msgpack/msgpack";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import {
	preferencesSnapshot,
	setPreferences,
} from "#lib/app-data/preferences.svelte.ts";
import { DEFAULT_APPEARANCE, storeTheme } from "#lib/theme/appearance.ts";
import { exportThemeBackup } from "#lib/theme/theme-backup.ts";
import ThemeBackup from "./ThemeBackup.svelte";

const { copyText, write } = vi.hoisted(() => ({
	copyText: vi.fn(),
	write: vi.fn(),
}));
vi.mock("#lib/platform/clipboard.ts", () => ({ copyText }));
vi.mock("#lib/app-data/index.ts", () => ({
	existsAppDataFile: () => Promise.resolve(true),
	readAppDataFile: () => Promise.resolve(encode({})),
	writeAppDataFileAtomic: write,
}));

const original = {
	id: "original",
	name: "Original",
	accent: "#ffda32",
	background: "#0c0c0b",
	glass: "#ffefc7",
};
const imported = { ...original, id: "ignore-my-id", name: "Imported" };
const initial = storeTheme(DEFAULT_APPEARANCE, original);
const text = exportThemeBackup([original, imported]);

beforeEach(async () => {
	copyText.mockReset().mockResolvedValue(undefined);
	write.mockReset().mockResolvedValue(undefined);
	await setPreferences({
		appearance: initial,
		appearanceMode: "system",
		units: "imperial",
	});
	write.mockClear();
});
afterEach(cleanup);

const editor = () =>
	screen.getByRole<HTMLTextAreaElement>("textbox", {
		name: "Paste theme backup JSON",
	});
const confirm = () =>
	screen.getByRole("button", { name: "Import these presets" });
async function preview() {
	await fireEvent.click(
		screen.getByText("Theme backup", { selector: "summary" }),
	);
	await fireEvent.input(editor(), { target: { value: text } });
	await fireEvent.click(
		screen.getByRole("button", { name: "Preview import" }),
	);
}

it("previews independently before merging, then keeps the active palette and mode", async () => {
	render(ThemeBackup, { disabled: false });
	await preview();
	expect(screen.getByText("Imported")).not.toBeNull();
	expect(write).not.toHaveBeenCalled();
	expect(copyText).not.toHaveBeenCalled();
	await fireEvent.click(confirm());
	await screen.findByText(
		"Presets imported. Your current theme is unchanged.",
	);
	expect(preferencesSnapshot()).toMatchObject({
		appearance: {
			...initial,
			savedThemes: [
				original,
				{ ...imported, id: expect.stringMatching(/^[0-9a-f-]{36}$/) },
			],
		},
		appearanceMode: "system",
		units: "imperial",
	});
	expect(document.activeElement).toBe(editor());
});

it("only copies on explicit request, and excludes local IDs", async () => {
	render(ThemeBackup, { disabled: false });
	await fireEvent.click(
		screen.getByText("Theme backup", { selector: "summary" }),
	);
	expect(copyText).not.toHaveBeenCalled();
	await fireEvent.click(
		screen.getByRole("button", { name: "Copy saved themes" }),
	);
	await screen.findByText("Saved themes copied.");
	expect(copyText).toHaveBeenCalledOnce();
	expect(copyText).toHaveBeenCalledWith(exportThemeBackup([original]));
	expect(write).not.toHaveBeenCalled();
});

it("preserves the preview and preferences after write failure for explicit retry", async () => {
	render(ThemeBackup, { disabled: false });
	await preview();
	write.mockRejectedValueOnce(new Error("fail"));
	await fireEvent.click(confirm());
	await screen.findByRole("alert");
	expect(preferencesSnapshot().appearance).toEqual(initial);
	await fireEvent.click(confirm());
	await screen.findByText(
		"Presets imported. Your current theme is unchanged.",
	);
});

it("drops a staged preview on account change", async () => {
	render(ThemeBackup, { disabled: false });
	await preview();
	clearAccountCaches();
	await tick();
	expect(
		screen.queryByRole("button", { name: "Import these presets" }),
	).toBeNull();
	expect(editor().value).toBe("");
	expect(preferencesSnapshot().appearance).toEqual(initial);
});

it("requires a fresh preview when a concurrent preset save changes the import plan", async () => {
	render(ThemeBackup, { disabled: false });
	await preview();
	const changed = storeTheme(initial, {
		...original,
		id: "parallel",
		name: "Parallel edit",
	});
	let finish!: () => void;
	write.mockImplementationOnce(
		() =>
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
	);
	const save = setPreferences({ appearance: changed });
	await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
	await fireEvent.click(confirm());
	finish();
	await save;
	await screen.findByText("Saved presets changed. Preview the import again.");
	expect(preferencesSnapshot().appearance).toEqual(changed);
	expect(write).toHaveBeenCalledOnce();
});
