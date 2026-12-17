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
	toastError: vi.fn(),
	openSettings: vi.fn(),
}));

vi.mock("svelte-sonner", () => ({ toast: { error: mocked.toastError } }));
vi.mock("#lib/platform/app-settings.ts", () => ({
	canOpenAppSettings: () => true,
	openAppSettings: mocked.openSettings,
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

function cameraPermissionState(state: PermissionState) {
	const status = Object.assign(new EventTarget(), { state });
	Object.defineProperty(navigator, "permissions", {
		configurable: true,
		value: { query: vi.fn().mockResolvedValue(status) },
	});
	return status;
}

it("explains a blocked camera with a Settings action instead of opening the picker", async () => {
	runningOn("ios");
	cameraPermissionState("denied");
	const { container, getByRole } = render(ComposerCameraAction, {
		props: { onClose: vi.fn() },
	});
	const input = container.querySelector("input")!;
	const click = vi.spyOn(input, "click");
	await new Promise((resolve) => setTimeout(resolve, 0));
	await fireEvent.click(getByRole("button", { name: "Take a photo" }));
	expect(mocked.toastError).toHaveBeenCalledOnce();
	expect(click).not.toHaveBeenCalled();
	const [message, options] = mocked.toastError.mock.calls[0]!;
	expect(message).toBe(
		"Camera access is off. Turn it on in Settings to take a photo for a message.",
	);
	expect(options.action.label).toBe("Settings");
	options.action.onClick();
	expect(mocked.openSettings).toHaveBeenCalledOnce();
	Reflect.deleteProperty(navigator, "permissions");
});

it("opens the camera picker when permission is granted or not yet asked", async () => {
	runningOn("ios");
	const status = cameraPermissionState("prompt");
	const { container, getByRole } = render(ComposerCameraAction, {
		props: { onClose: vi.fn() },
	});
	const click = vi.spyOn(container.querySelector("input")!, "click");
	await fireEvent.click(getByRole("button", { name: "Take a photo" }));
	expect(click).toHaveBeenCalledOnce();
	expect(mocked.toastError).not.toHaveBeenCalled();
	// Turning the camera off in Settings while the sheet is open is picked up.
	status.state = "denied";
	status.dispatchEvent(new Event("change"));
	await fireEvent.click(getByRole("button", { name: "Take a photo" }));
	expect(mocked.toastError).toHaveBeenCalledOnce();
	expect(click).toHaveBeenCalledOnce();
	Reflect.deleteProperty(navigator, "permissions");
});
