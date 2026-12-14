// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";

import { runningOn } from "#lib/test/platform.ts";
import ComposerCameraAction from "./ComposerCameraAction.svelte";

const mocked = vi.hoisted(() => ({
	state: { conversationId: "a:b", disabled: false, recording: false },
	stage: vi.fn(),
	discard: vi.fn(),
	offer: vi.fn(),
}));

vi.mock("#lib/platform/media-intake.svelte.ts", () => ({
	stageFile: mocked.stage,
}));
vi.mock("#lib/platform/media-file.ts", () => ({
	discardStagedMedia: mocked.discard,
}));
vi.mock("../../message-composer-context.svelte", () => ({
	getMessageComposerContext: () => () => mocked.state,
}));
vi.mock("../../send-media/send-media-offer.svelte", () => ({
	getSendMediaOffer: () => ({ offer: mocked.offer }),
}));

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	mocked.state.conversationId = "a:b";
});

it("offers a staged camera photo for review, rather than sending it", async () => {
	runningOn("ios");
	const close = vi.fn();
	const file = new File(["image"], "photo.jpg", { type: "image/jpeg" });
	const media = { source: "staged", id: "camera-1" };
	mocked.stage.mockResolvedValue(media);
	const { container, getByRole } = render(ComposerCameraAction, {
		props: { onClose: close },
	});
	expect(getByRole("button", { name: "Take a photo" })).toBeTruthy();
	const input = container.querySelector("input")!;
	expect(input.getAttribute("capture")).toBe("environment");
	await fireEvent.change(input, { target: { files: [file] } });
	await vi.waitFor(() =>
		expect(mocked.offer).toHaveBeenCalledWith({
			conversationId: "a:b",
			media: [media],
		}),
	);
	expect(mocked.stage).toHaveBeenCalledWith(file);
	expect(close).toHaveBeenCalledOnce();
});

it("discards the staged photo if the conversation changes", async () => {
	runningOn("ios");
	const media = { source: "staged", id: "camera-2" };
	let finish!: (result: typeof media) => void;
	mocked.stage.mockImplementation(
		() =>
			new Promise<typeof media>((resolve) => {
				finish = resolve;
			}),
	);
	const close = vi.fn();
	const { container } = render(ComposerCameraAction, {
		props: { onClose: close },
	});
	await fireEvent.change(container.querySelector("input")!, {
		target: {
			files: [new File(["image"], "photo.jpg", { type: "image/jpeg" })],
		},
	});
	mocked.state.conversationId = "c:d";
	finish(media);
	await vi.waitFor(() =>
		expect(mocked.discard).toHaveBeenCalledWith([media]),
	);
	expect(mocked.offer).not.toHaveBeenCalled();
	expect(close).not.toHaveBeenCalled();
});

it("does not expose the iPhone camera control on desktop", () => {
	runningOn("windows");
	const { queryByRole } = render(ComposerCameraAction, {
		props: { onClose: vi.fn() },
	});
	expect(queryByRole("button", { name: "Take a photo" })).toBeNull();
});
