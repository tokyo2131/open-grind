// @vitest-environment jsdom

import { expect, it, vi } from "vitest";

const { invokeMock, toastError } = vi.hoisted(() => ({
	invokeMock: vi.fn(),
	toastError: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tauri-apps/api/core")>()),
	invoke: invokeMock,
}));
vi.mock("svelte-sonner", () => ({ toast: { error: toastError } }));

import { screenMedia } from "#lib/platform/media-intake.svelte.ts";
import type { PickedMedia } from "#lib/platform/media-picker.ts";

function staged(id: string): PickedMedia {
	return { source: "staged", key: id, mimeType: null, id };
}

it("discards the entire batch silently if the opener leaves during inspection", async () => {
	const pending = Promise.withResolvers<{ kind: string; size: number }>();
	let isCurrent = true;
	invokeMock.mockImplementation((command: string) =>
		command === "inspect_media_file" ? pending.promise : Promise.resolve(),
	);

	const screening = screenMedia({
		media: ["pending", "unread"].map(staged),
		videos: true,
		isCurrent: () => isCurrent,
	});
	isCurrent = false;
	pending.resolve({ kind: "unsupported", size: 1 });

	await expect(screening).resolves.toEqual([]);
	expect(toastError).not.toHaveBeenCalled();
	expect(invokeMock.mock.calls).toEqual([
		["inspect_media_file", { file: { id: "pending", source: "staged" } }],
		["discard_staged_media", { id: "pending" }],
		["discard_staged_media", { id: "unread" }],
	]);
});
