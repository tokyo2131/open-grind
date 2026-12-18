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
import { DEFAULT_APPEARANCE } from "#lib/theme/appearance.ts";
import DisplayBackup from "./DisplayBackup.svelte";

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

const legacyBackup = {
	format: "nightgilt-display-settings",
	version: 1,
	mode: "light",
	units: "metric",
	palette: { preset: "tide" },
};
const incoming = JSON.stringify(legacyBackup);
const editor = () =>
	screen.getByRole<HTMLTextAreaElement>("textbox", {
		name: "Paste display backup JSON",
	});
const apply = () =>
	screen.getByRole("button", { name: "Apply display settings" });
const preview = async () => {
	await fireEvent.input(editor(), { target: { value: incoming } });
	await fireEvent.click(
		screen.getByRole("button", { name: "Preview display settings" }),
	);
};
async function open() {
	render(DisplayBackup, { disabled: false });
	await fireEvent.click(
		screen.getByText("Display settings backup", { selector: "summary" }),
	);
}
beforeEach(async () => {
	copyText.mockReset().mockResolvedValue(undefined);
	write.mockReset().mockResolvedValue(undefined);
	await setPreferences({
		appearance: { ...DEFAULT_APPEARANCE, nativeGlass: false },
		appearanceMode: "system",
		units: "imperial",
		incognitoMode: true,
		notificationsEnabled: true,
		hapticFeedback: true,
	});
	write.mockClear();
});
afterEach(cleanup);

it("only restores an explicit reviewed backup and puts focus back in the form", async () => {
	await open();
	await preview();
	expect(screen.getByText("Light")).toBeTruthy();
	expect(screen.getByText("Metric")).toBeTruthy();
	expect(write).not.toHaveBeenCalled();
	await fireEvent.click(apply());
	await screen.findByText("Display settings restored.");
	expect(preferencesSnapshot()).toMatchObject({
		appearance: { preset: "tide", nativeGlass: false },
		appearanceMode: "light",
		units: "metric",
		incognitoMode: true,
		notificationsEnabled: true,
	});
	expect(document.activeElement).toBe(editor());
});
it("copies nothing until requested", async () => {
	await open();
	expect(copyText).not.toHaveBeenCalled();
	await fireEvent.click(
		screen.getByRole("button", { name: "Copy display settings" }),
	);
	await screen.findByText("Display settings copied.");
	expect(JSON.parse(copyText.mock.calls[0]![0] as string)).toEqual({
		format: "nightgilt-display-settings",
		version: 2,
		hapticFeedback: true,
		mode: "system",
		units: "imperial",
		palette: { preset: "nightgilt" },
	});
});
it("invalidates the old review after a newer device setting was saved", async () => {
	await open();
	await preview();
	await setPreferences({ appearanceMode: "dark" });
	await fireEvent.click(apply());
	await screen.findByText(
		"Display settings changed. Preview this backup again.",
	);
	expect(preferencesSnapshot().appearanceMode).toBe("dark");
	expect(write).toHaveBeenCalledOnce();
});
it("drops review and input on account clear", async () => {
	await open();
	await preview();
	clearAccountCaches();
	await tick();
	expect(editor().value).toBe("");
	expect(
		screen.queryByRole("button", { name: "Apply display settings" }),
	).toBeNull();
	expect(write).not.toHaveBeenCalled();
});
it("drops the review when the pasted text changes", async () => {
	await open();
	await preview();
	await fireEvent.input(editor(), { target: { value: incoming + " " } });
	expect(
		screen.queryByRole("button", { name: "Apply display settings" }),
	).toBeNull();
	expect(write).not.toHaveBeenCalled();
});

it("does not start a queued restore after account replacement", async () => {
	await open();
	await preview();
	let finish!: () => void;
	write.mockImplementationOnce(
		() =>
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
	);
	const held = setPreferences({ hapticFeedback: false });
	await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
	await fireEvent.click(apply());
	clearAccountCaches();
	finish();
	await held;
	await vi.waitFor(() => expect(editor().matches(":disabled")).toBe(false));
	expect(write).toHaveBeenCalledOnce();
	expect(preferencesSnapshot().appearanceMode).toBe("system");
	expect(editor().value).toBe("");
});

it("allows an explicit retry after storage refused the restored settings", async () => {
	await open();
	await preview();
	write.mockRejectedValueOnce(new Error("disk busy"));
	await fireEvent.click(apply());
	await screen.findByText("Could not restore display settings. Try again.");
	expect(preferencesSnapshot().appearanceMode).toBe("system");
	await fireEvent.click(apply());
	await screen.findByText("Display settings restored.");
	expect(preferencesSnapshot().appearanceMode).toBe("light");
});

const filePicker = () =>
	screen.getByLabelText<HTMLInputElement>("Choose a display backup file");
const selectFile = (file: { size: number; text: () => Promise<string> }) =>
	fireEvent.change(filePicker(), { target: { files: [file] } });

it("previews a selected file without writing changes", async () => {
	await open();
	await selectFile({
		size: incoming.length,
		text: () => Promise.resolve(incoming),
	});
	await screen.findByText("Metric");
	expect(write).not.toHaveBeenCalled();
	await fireEvent.click(apply());
	await screen.findByText("Display settings restored.");
	expect(preferencesSnapshot().appearanceMode).toBe("light");
});

it("rejects an oversized file without reading it", async () => {
	await open();
	const read = vi.fn();
	await selectFile({ size: 1025, text: read });
	await screen.findByRole("alert");
	expect(read).not.toHaveBeenCalled();
	expect(write).not.toHaveBeenCalled();
});

it("does not offer a file preview from a previous account", async () => {
	await open();
	let complete!: (value: string) => void;
	const text = () => new Promise<string>((resolve) => (complete = resolve));
	await selectFile({ size: incoming.length, text });
	clearAccountCaches();
	complete(incoming);
	await vi.waitFor(() =>
		expect(filePicker().matches(":disabled")).toBe(false),
	);
	expect(
		screen.queryByRole("button", { name: "Apply display settings" }),
	).toBeNull();
	expect(editor().value).toBe("");
	expect(write).not.toHaveBeenCalled();
});

function stubFileSharing(share: Navigator["share"], supported = true) {
	const original = navigator;
	vi.stubGlobal(
		"navigator",
		new Proxy(original, {
			get: (target, name): unknown =>
				name === "share"
					? share
					: name === "canShare"
						? () => supported
						: Reflect.get(target, name),
		}),
	);
}

it("only offers file export when the environment can share the backup", async () => {
	await open();
	expect(
		screen.queryByRole("button", { name: "Share a display settings file" }),
	).toBeNull();
	expect(
		screen.getByRole("button", { name: "Copy display settings" }),
	).toBeTruthy();
});

it("shares only a display backup file after an explicit click", async () => {
	const share = vi
		.fn<(data: ShareData) => Promise<void>>()
		.mockResolvedValue(undefined);
	stubFileSharing(share);
	try {
		await open();
		expect(share).not.toHaveBeenCalled();
		await fireEvent.click(
			screen.getByRole("button", {
				name: "Share a display settings file",
			}),
		);
		expect(share).toHaveBeenCalledOnce();
		const file = share.mock.calls[0]?.[0].files?.[0];
		expect(file).toMatchObject({
			name: "nightgilt-display-settings.json",
			type: "application/json",
		});
		expect(file).toBeDefined();
		const json = await new Promise<string>((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => {
				if (typeof reader.result === "string") resolve(reader.result);
				else reject(new Error("Expected JSON text"));
			};
			reader.onerror = reject;
			reader.readAsText(file!);
		});
		expect(JSON.parse(json)).toEqual({
			format: "nightgilt-display-settings",
			version: 2,
			hapticFeedback: true,
			mode: "system",
			units: "imperial",
			palette: { preset: "nightgilt" },
		});
	} finally {
		vi.unstubAllGlobals();
	}
});

it("does not offer a file if the share API cannot handle it", async () => {
	const share = vi.fn<Navigator["share"]>();
	stubFileSharing(share, false);
	try {
		await open();
		expect(
			screen.queryByRole("button", {
				name: "Share a display settings file",
			}),
		).toBeNull();
		expect(share).not.toHaveBeenCalled();
	} finally {
		vi.unstubAllGlobals();
	}
});

it.each([
	{ name: "AbortError", alert: false },
	{ name: "NotAllowedError", alert: true },
])(
	"handles $name without claiming the file was saved",
	async ({ name, alert }) => {
		const share = vi
			.fn<Navigator["share"]>()
			.mockRejectedValue(new DOMException("fixture", name));
		stubFileSharing(share);
		try {
			await open();
			const button = screen.getByRole<HTMLButtonElement>("button", {
				name: "Share a display settings file",
			});
			await fireEvent.click(button);
			await vi.waitFor(() => expect(button.disabled).toBe(false));
			expect(share).toHaveBeenCalledOnce();
			if (alert)
				expect(screen.getByRole("alert").textContent).toContain(
					"You can still copy",
				);
			else expect(screen.queryByRole("alert")).toBeNull();
			expect(screen.queryByRole("status")).toBeNull();
		} finally {
			vi.unstubAllGlobals();
		}
	},
);

it("previews haptics and applies the portable preference only on explicit confirmation", async () => {
	await open();
	await fireEvent.input(editor(), {
		target: {
			value: JSON.stringify({
				...legacyBackup,
				version: 2,
				hapticFeedback: false,
			}),
		},
	});
	await fireEvent.click(
		screen.getByRole("button", { name: "Preview display settings" }),
	);
	expect(screen.getByText("Off", { exact: true })).toBeTruthy();
	expect(write).not.toHaveBeenCalled();
	expect(preferencesSnapshot().hapticFeedback).toBe(true);
	await fireEvent.click(apply());
	await screen.findByText("Display settings restored.");
	expect(preferencesSnapshot().hapticFeedback).toBe(false);
	expect(preferencesSnapshot().incognitoMode).toBe(true);
});
