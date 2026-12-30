// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import { PSEUDO_MESSAGE } from "#lib/i18n/fixtures/pseudo-message.ts";
import { setLocale, SOURCE_LOCALE, t } from "#lib/i18n/index.ts";
import ConversationCalls from "./ConversationCalls.svelte";

const connection = vi.hoisted(() => ({ connect: vi.fn(), hangup: vi.fn() }));
vi.mock("#lib/calling/connect-peer-call.ts", () => ({
	connectPeerCall: connection.connect,
}));

const relay = new URL("ws://127.0.0.1:48152/call");
const originalMediaDevices = Object.getOwnPropertyDescriptor(
	navigator,
	"mediaDevices",
);

afterEach(async () => {
	cleanup();
	vi.resetAllMocks();
	if (originalMediaDevices)
		Object.defineProperty(navigator, "mediaDevices", originalMediaDevices);
	else Reflect.deleteProperty(navigator, "mediaDevices");
	await setLocale({ locale: SOURCE_LOCALE });
});

it.each([
	["Voice call", false],
	["Video call", { facingMode: "user" }],
])(
	"only asks for %s permissions after explicit connect and ends on close",
	async (kind, video) => {
		const stop = vi.fn();
		const stream = { getTracks: () => [{ stop }] };
		const getUserMedia = vi.fn().mockResolvedValue(stream);
		Object.defineProperty(navigator, "mediaDevices", {
			configurable: true,
			value: { getUserMedia },
		});
		connection.connect.mockReturnValue({
			state: "connected",
			hangup: connection.hangup,
		});
		const mounted = render(ConversationCalls, { props: { relay } });
		await fireEvent.click(screen.getByRole("button", { name: kind }));
		const connect = await screen.findByRole<HTMLButtonElement>("button", {
			name: "Connect",
		});
		expect(connect.disabled).toBe(true);
		expect(getUserMedia).not.toHaveBeenCalled();
		await fireEvent.input(screen.getByLabelText("Invitation code"), {
			target: { value: "a".repeat(64) },
		});
		await fireEvent.click(connect);
		await vi.waitFor(() =>
			expect(connection.connect).toHaveBeenCalledOnce(),
		);
		expect(getUserMedia).toHaveBeenCalledWith({ audio: true, video });
		mounted.unmount();
		expect(connection.hangup).toHaveBeenCalledOnce();
		expect(stop).toHaveBeenCalledOnce();
	},
);

it("localizes call controls, dialog title, and permission feedback", async () => {
	const getUserMedia = vi
		.fn()
		.mockRejectedValue(new DOMException("", "NotAllowedError"));
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: { getUserMedia },
	});
	render(ConversationCalls, { props: { relay } });
	const video = screen.getByRole("button", { name: "Video call" });

	await setLocale({ locale: "en-XA" });
	expect(video.getAttribute("aria-label")).toMatch(PSEUDO_MESSAGE);
	await fireEvent.click(video);
	expect(
		await screen.findByRole("dialog", {
			name: t("chat.conversation.calls.video"),
		}),
	).toBeTruthy();
	const invitation = screen.getByLabelText(
		t("chat.conversation.calls.invitationCode"),
	);
	await fireEvent.input(invitation, { target: { value: "a".repeat(64) } });
	await fireEvent.click(
		screen.getByRole("button", {
			name: t("chat.conversation.calls.connect"),
		}),
	);
	const feedback = await screen.findByText(
		t("chat.conversation.calls.status.allowCameraAndMicrophone"),
	);
	expect(feedback.textContent).toMatch(PSEUDO_MESSAGE);
	expect(feedback.getAttribute("role")).toBe("status");
	expect(connection.connect).not.toHaveBeenCalled();
});

async function requestVideo() {
	render(ConversationCalls, { props: { relay } });
	await fireEvent.click(screen.getByRole("button", { name: "Video call" }));
	await fireEvent.input(screen.getByLabelText("Invitation code"), {
		target: { value: "b".repeat(64) },
	});
	await fireEvent.click(screen.getByRole("button", { name: "Connect" }));
}

it("ends a running call immediately when its account resets", async () => {
	const stop = vi.fn();
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: {
			getUserMedia: vi
				.fn()
				.mockResolvedValue({ getTracks: () => [{ stop }] }),
		},
	});
	connection.connect.mockReturnValue({
		state: "connected",
		hangup: connection.hangup,
	});
	await requestVideo();
	await vi.waitFor(() => expect(connection.connect).toHaveBeenCalledOnce());

	clearAccountCaches();
	expect(connection.hangup).toHaveBeenCalledOnce();
	expect(stop).toHaveBeenCalledOnce();
});

it("stops a late camera stream without connecting it to a replacement account", async () => {
	const stop = vi.fn();
	const late = Promise.withResolvers<{
		getTracks: () => { stop: () => void }[];
	}>();
	const getUserMedia = vi.fn().mockReturnValue(late.promise);
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: { getUserMedia },
	});
	connection.connect.mockReturnValue({
		state: "connected",
		hangup: connection.hangup,
	});
	await requestVideo();
	expect(getUserMedia).toHaveBeenCalledOnce();

	clearAccountCaches();
	late.resolve({ getTracks: () => [{ stop }] });
	await late.promise;
	await Promise.resolve();
	expect(stop).toHaveBeenCalledOnce();
	expect(connection.connect).not.toHaveBeenCalled();
});

it("keeps the microphone muted when capture finishes after pressing Mute", async () => {
	const track = { enabled: true, stop: vi.fn() };
	const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
	const pending = Promise.withResolvers<typeof stream>();
	const getUserMedia = vi.fn().mockReturnValue(pending.promise);
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: { getUserMedia },
	});
	let enabledWhenConnected: boolean | undefined;
	connection.connect.mockImplementation(() => {
		enabledWhenConnected = track.enabled;
		return { state: "connected", hangup: connection.hangup };
	});

	await requestVideo();
	expect(getUserMedia).toHaveBeenCalledOnce();
	await fireEvent.click(screen.getByRole("button", { name: "Mute" }));
	expect(screen.getByRole("button", { name: "Unmute" })).toBeTruthy();

	pending.resolve(stream);
	await vi.waitFor(() => expect(connection.connect).toHaveBeenCalledOnce());
	expect(enabledWhenConnected).toBe(false);
	expect(track.enabled).toBe(false);

	await fireEvent.click(screen.getByRole("button", { name: "Unmute" }));
	expect(track.enabled).toBe(true);
});

it("turns the speaker off and switches the camera on a video call", async () => {
	const front = { kind: "video", stop: vi.fn() };
	const back = { kind: "video", stop: vi.fn() };
	const audio = { kind: "audio", enabled: true, stop: vi.fn() };
	const videoTracks = [front];
	const stream = {
		getAudioTracks: () => [audio],
		getVideoTracks: () => videoTracks,
		getTracks: () => [audio, ...videoTracks],
		addTrack: (track: typeof front) => {
			videoTracks.push(track);
		},
		removeTrack: (track: typeof front) => {
			const index = videoTracks.indexOf(track);
			if (index >= 0) videoTracks.splice(index, 1);
		},
	};
	const rear = { getVideoTracks: () => [back], getTracks: () => [back] };
	const getUserMedia = vi
		.fn()
		.mockResolvedValueOnce(stream)
		.mockResolvedValueOnce(rear);
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: { getUserMedia },
	});
	const replaceVideoTrack = vi.fn().mockResolvedValue(undefined);
	connection.connect.mockReturnValue({
		state: "connected",
		hangup: connection.hangup,
		replaceVideoTrack,
	});

	await requestVideo();
	await vi.waitFor(() => expect(connection.connect).toHaveBeenCalledOnce());

	const media = screen.getByLabelText<HTMLVideoElement>("Call media");
	await fireEvent.click(screen.getByRole("button", { name: "Speaker on" }));
	expect(media.muted).toBe(true);
	expect(screen.getByRole("button", { name: "Speaker off" })).toBeTruthy();

	await fireEvent.click(screen.getByRole("button", { name: "Flip camera" }));
	await vi.waitFor(() =>
		expect(replaceVideoTrack).toHaveBeenCalledWith(back),
	);
	expect(getUserMedia).toHaveBeenLastCalledWith({
		audio: false,
		video: { facingMode: "environment" },
	});
	expect(front.stop).toHaveBeenCalledOnce();
	expect(videoTracks).toEqual([back]);
});

it("hangs up from the call controls and stops the camera", async () => {
	const stop = vi.fn();
	const stream = {
		getAudioTracks: () => [{ enabled: true, stop }],
		getVideoTracks: () => [],
		getTracks: () => [{ stop }],
	};
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
	});
	connection.connect.mockReturnValue({
		state: "connected",
		hangup: connection.hangup,
		replaceVideoTrack: vi.fn(),
	});

	await requestVideo();
	await vi.waitFor(() => expect(connection.connect).toHaveBeenCalledOnce());
	await fireEvent.click(screen.getByRole("button", { name: "Hang up" }));

	expect(connection.hangup).toHaveBeenCalledOnce();
	expect(stop).toHaveBeenCalled();
	expect(screen.getByRole("status").textContent).toBe("Call ended.");
});
