// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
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

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	if (originalMediaDevices)
		Object.defineProperty(navigator, "mediaDevices", originalMediaDevices);
	else Reflect.deleteProperty(navigator, "mediaDevices");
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
