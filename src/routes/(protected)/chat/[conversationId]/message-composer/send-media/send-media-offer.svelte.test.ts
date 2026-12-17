import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { screen, preview, discard, error } = vi.hoisted(() => ({
	screen: vi.fn(),
	preview: vi.fn(),
	discard: vi.fn<(media: PickedMedia[]) => Promise<void>>(),
	error: vi.fn(),
}));

vi.mock("#lib/platform/media-intake.svelte.ts", () => ({
	screenMedia: screen,
}));
vi.mock("#lib/platform/media-file.ts", () => ({
	discardStagedMedia: discard,
	previewMedia: preview,
}));
vi.mock("svelte-sonner", () => ({ toast: { error } }));

import type { PickedMedia } from "#lib/platform/media-picker.ts";
import { SendMediaOffer } from "./send-media-offer.svelte";

const stage = (id: string) =>
	({
		source: "staged",
		id,
		key: id,
		mimeType: "image/png",
	}) satisfies PickedMedia;
const scanned = (media: PickedMedia) => ({
	media,
	inspection: { kind: "photo" as const, size: 1, width: 1, height: 1 },
});
const stops: (() => void)[] = [];

function open(): SendMediaOffer {
	const model = new SendMediaOffer();
	stops.push(
		$effect.root(() => {
			for (const conversationId of ["1:2", "1:3"])
				model.lend(() => ({
					conversationId,
					disabled: false,
					recording: false,
					sendMessages: vi.fn(),
				}));
		}),
	);
	flushSync();
	return model;
}

beforeEach(() => {
	screen.mockReset();
	preview.mockReset().mockResolvedValue(null);
	discard.mockReset().mockResolvedValue(undefined);
	error.mockClear();
});
afterEach(() => {
	for (const stop of stops.splice(0)) stop();
});

describe("SendMediaOffer lifetimes", () => {
	it("discards a previous chat’s late selection without replacing the current batch", async () => {
		const model = open();
		const before = stage("old");
		const after = stage("current");
		const pending = Promise.withResolvers<ReturnType<typeof scanned>[]>();
		screen
			.mockReturnValueOnce(pending.promise)
			.mockResolvedValueOnce([scanned(after)]);

		model.keepFor("1:2");
		const earlier = model.offer({ conversationId: "1:2", media: [before] });
		model.keepFor("1:3");
		await model.offer({ conversationId: "1:3", media: [after] });
		pending.resolve([scanned(before)]);
		await earlier;

		expect(model.items.map(({ media }) => media.key)).toEqual(["current"]);
		expect(discard).toHaveBeenCalledWith([before]);
		expect(discard).not.toHaveBeenCalledWith([after]);
	});

	it("cannot revive an old selection by returning to the same chat", async () => {
		const model = open();
		const before = stage("abandoned");
		const pending = Promise.withResolvers<ReturnType<typeof scanned>[]>();
		screen.mockReturnValueOnce(pending.promise);

		model.keepFor("1:2");
		const earlier = model.offer({ conversationId: "1:2", media: [before] });
		model.keepFor(null);
		model.keepFor("1:2");
		pending.resolve([scanned(before)]);
		await earlier;

		expect(model.items).toHaveLength(0);
		expect(discard).toHaveBeenCalledExactlyOnceWith([before]);
		expect(preview).not.toHaveBeenCalled();
	});

	it("does not announce or discard twice when a cancelled preview rejects", async () => {
		const model = open();
		const before = stage("dismissed");
		const after = stage("kept");
		const opening = Promise.withResolvers<null>();
		screen
			.mockResolvedValueOnce([scanned(before)])
			.mockResolvedValueOnce([scanned(after)]);
		preview.mockReturnValueOnce(opening.promise);
		model.keepFor("1:2");
		await model.offer({ conversationId: "1:2", media: [before] });
		model.cancel();
		await model.offer({ conversationId: "1:2", media: [after] });
		opening.reject(new Error("closed preview"));
		await opening.promise.catch(() => {});

		expect(error).not.toHaveBeenCalled();
		expect(model.items.map(({ media }) => media.key)).toEqual(["kept"]);
		expect(
			discard.mock.calls.filter(([media]) =>
				media.some(({ key }) => key === before.key),
			),
		).toHaveLength(1);
	});
});
