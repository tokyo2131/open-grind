// @vitest-environment jsdom

import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ipc = vi.hoisted(() => ({
	looksLikeIos: vi.fn(),
	native: {
		open: vi.fn(),
		close: vi.fn(),
		enable: vi.fn(),
		erase: vi.fn(),
		list: vi.fn(),
		add: vi.fn(),
		remove: vi.fn(),
	},
}));

let active = $state(true);
let unlocked = $state(true);
let pin = $state(true);

vi.mock("#lib/journal/private-journal.ts", async (original) => ({
	...(await original<typeof import("#lib/journal/private-journal.ts")>()),
	privateJournal: ipc.native,
}));
vi.mock("#lib/platform/os.ts", () => ({ looksLikeIos: ipc.looksLikeIos }));
vi.mock("#lib/platform/app-lock.svelte.ts", () => ({
	appLockCanShowContent: () => unlocked,
	appLockStatus: () => ({ enabled: pin }),
}));
vi.mock("#lib/api/app-lifecycle.svelte.ts", () => ({
	appLifecycle: {
		get active() {
			return active;
		},
	},
}));
vi.mock("#lib/util/breakpoints.svelte.ts", () => ({
	above: () => ({ current: true }),
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import PrivateJournal from "./PrivateJournal.svelte";

const entry = {
	id: 8,
	details: {
		category: "test",
		occurredAtMs: 1_790_000_000_000,
		note: "Synthetic note",
	},
};

beforeEach(() => {
	active = true;
	unlocked = true;
	pin = true;
	ipc.looksLikeIos.mockReset().mockReturnValue(true);
	for (const method of Object.values(ipc.native))
		method.mockReset().mockResolvedValue(undefined);
	ipc.native.open.mockResolvedValue({ ticket: "opaque", enabled: true });
	ipc.native.list.mockResolvedValue([entry]);
});

afterEach(cleanup);

async function open() {
	await fireEvent.click(
		screen.getByRole("button", { name: "Open private journal" }),
	);
	return screen.findByRole("dialog", { name: "Private Journal" });
}

describe("Private Journal privacy and actions", () => {
	it("does not offer or read the journal outside iOS", () => {
		ipc.looksLikeIos.mockReturnValue(false);
		render(PrivateJournal);
		expect(
			screen.queryByRole("button", { name: "Open private journal" }),
		).toBeNull();
		expect(ipc.native.open).not.toHaveBeenCalled();
	});

	it("does not allow opening without an app PIN", async () => {
		pin = false;
		render(PrivateJournal);
		const trigger = screen.getByRole("button", {
			name: "Open private journal",
		});
		expect(trigger).toHaveProperty("disabled", true);
		await fireEvent.click(trigger);
		expect(ipc.native.open).not.toHaveBeenCalled();
	});

	it("does not read until opened, and hides all content when the app is locked", async () => {
		render(PrivateJournal);
		expect(ipc.native.open).not.toHaveBeenCalled();
		const dialog = await open();
		expect(await within(dialog).findByText("Synthetic note")).toBeTruthy();
		unlocked = false;
		await tick();
		expect(screen.queryByText("Synthetic note")).toBeNull();
		expect(ipc.native.close).toHaveBeenCalledExactlyOnceWith("opaque");
	});

	it("requires consent and doesn't retain or copy anything merely by starting it", async () => {
		ipc.native.open.mockResolvedValue({ ticket: "opaque", enabled: false });
		render(PrivateJournal);
		const dialog = await open();
		await fireEvent.click(
			await within(dialog).findByRole("button", {
				name: "Turn on private journal",
			}),
		);
		expect(
			within(dialog).getByText(/aren’t synced or backed up/),
		).toBeTruthy();
		expect(ipc.native.enable).not.toHaveBeenCalled();
		await fireEvent.click(
			within(dialog).getByRole("button", { name: "Confirm" }),
		);
		expect(ipc.native.enable).toHaveBeenCalledExactlyOnceWith("opaque");
		expect(ipc.native.list).not.toHaveBeenCalled();
		expect(ipc.native.add).not.toHaveBeenCalled();
	});

	it("drops delayed results after the app backgrounds and does not reopen automatically", async () => {
		const pending = Promise.withResolvers<unknown>();
		ipc.native.list.mockReturnValueOnce(pending.promise);
		render(PrivateJournal);
		await open();
		await vi.waitFor(() => expect(ipc.native.list).toHaveBeenCalled());
		active = false;
		await tick();
		pending.resolve([entry]);
		active = true;
		await tick();
		expect(screen.queryByText("Synthetic note")).toBeNull();
		expect(ipc.native.open).toHaveBeenCalledTimes(1);
	});

	it("discards a prior user's pending erase when account state changes", async () => {
		render(PrivateJournal);
		const dialog = await open();
		await fireEvent.click(
			await within(dialog).findByRole("button", {
				name: "Erase private journal",
			}),
		);
		const obsolete = within(dialog).getByRole("button", {
			name: "Confirm",
		});
		clearAccountCaches();
		await fireEvent.click(obsolete);
		expect(ipc.native.erase).not.toHaveBeenCalled();
		expect(screen.queryByText("Synthetic note")).toBeNull();
	});

	it("only removes the selected local entry after confirmation", async () => {
		ipc.native.remove.mockResolvedValueOnce(true);
		render(PrivateJournal);
		const dialog = await open();
		await fireEvent.click(
			await within(dialog).findByRole("button", { name: "Remove entry" }),
		);
		expect(ipc.native.remove).not.toHaveBeenCalled();
		await fireEvent.click(
			within(dialog).getByRole("button", { name: "Confirm" }),
		);
		expect(ipc.native.remove).toHaveBeenCalledExactlyOnceWith("opaque", 8);
		expect(await within(dialog).findByText("No entries yet.")).toBeTruthy();
	});

	it("does not retry an uncertain write or display it as successful", async () => {
		ipc.native.add.mockRejectedValueOnce(
			new Error("Synthetic IPC failure"),
		);
		render(PrivateJournal);
		const dialog = await open();
		await fireEvent.input(await within(dialog).findByLabelText("Date"), {
			target: { value: "2026-12-01" },
		});
		await fireEvent.click(
			within(dialog).getByRole("button", { name: "Save entry" }),
		);
		expect((await within(dialog).findByRole("alert")).textContent).toMatch(
			/couldn’t be confirmed/,
		);
		expect(ipc.native.add).toHaveBeenCalledTimes(1);
		expect(within(dialog).queryByText("Synthetic note")).toBeNull();
	});
});
