import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { connectPeerCall } from "./connect-peer-call.ts";
import {
	FakeMediaStream,
	FakePeerConnection,
	FakeSocket,
	FakeTrack,
	flush,
	installFakeWebRtc,
} from "./fake-webrtc-test-helpers.ts";

const relay = new URL("ws://127.0.0.1:48152/call");
const roomToken = "a".repeat(64);

beforeEach(installFakeWebRtc);
afterEach(() => vi.unstubAllGlobals());

function dial(
	side: "caller" | "callee",
	kind: "voice" | "video" = "video",
	extra: Partial<Parameters<typeof connectPeerCall>[0]> = {},
) {
	const local = new FakeMediaStream([
		new FakeTrack("audio"),
		...(kind === "video" ? [new FakeTrack("video")] : []),
	]);
	const onRemoteMedia = vi.fn();
	const onEnd = vi.fn();
	const call = connectPeerCall({
		relay,
		roomToken,
		side,
		kind,
		local: local as unknown as MediaStream,
		iceServers: [],
		onRemoteMedia,
		onEnd,
		...extra,
	});
	const socket = FakeSocket.instances.at(-1)!;
	const peer = FakePeerConnection.instances.at(-1)!;
	return { call, socket, peer, local, onRemoteMedia, onEnd };
}

test("caller authenticates, offers once the callee joins, then applies the answer", async () => {
	const { call, socket, peer } = dial("caller");
	socket.open();
	expect(socket.sent).toEqual([roomToken]);
	socket.receive({ type: "joined" });
	await flush();
	expect(JSON.parse(socket.sent[1]!)).toEqual({
		type: "offer",
		sdp: "v=0 offer",
	});
	// A duplicate join must not produce a second offer.
	socket.receive({ type: "joined" });
	await flush();
	expect(peer.createOffer).toHaveBeenCalledOnce();
	socket.receive({ type: "answer", sdp: "v=0 remote" });
	await flush();
	expect(peer.remoteDescription).toEqual({
		type: "answer",
		sdp: "v=0 remote",
	});
	peer.setConnectionState("connected");
	expect(call.state).toBe("connected");
});

test("callee answers the caller's offer and ignores signals meant for the caller", async () => {
	const { socket, peer } = dial("callee");
	socket.open();
	socket.receive({ type: "joined" });
	socket.receive({ type: "answer", sdp: "v=0 wrong" });
	await flush();
	expect(peer.createOffer).not.toHaveBeenCalled();
	expect(peer.remoteDescription).toBeNull();
	socket.receive({ type: "offer", sdp: "v=0 remote offer" });
	await flush();
	expect(peer.remoteDescription).toEqual({
		type: "offer",
		sdp: "v=0 remote offer",
	});
	expect(JSON.parse(socket.sent.at(-1)!)).toEqual({
		type: "answer",
		sdp: "v=0 answer",
	});
});

test("refuses a non-loopback plain-text relay or a malformed invitation before touching media", () => {
	const local = new FakeMediaStream([new FakeTrack("audio")]);
	const base = {
		side: "caller" as const,
		kind: "voice" as const,
		local: local as unknown as MediaStream,
		iceServers: [],
		onRemoteMedia: () => {},
		onEnd: () => {},
	};
	expect(() =>
		connectPeerCall({
			...base,
			relay: new URL("ws://example.com/call"),
			roomToken,
		}),
	).toThrow("Invalid call address or invitation");
	expect(() =>
		connectPeerCall({ ...base, relay, roomToken: "not-a-token" }),
	).toThrow("Invalid call address or invitation");
	expect(FakePeerConnection.instances).toHaveLength(0);
	expect(FakeSocket.instances).toHaveLength(0);
});

test("a setup failure ends the call with an error instead of hanging", async () => {
	const { socket, peer, onEnd } = dial("caller");
	peer.createOffer.mockRejectedValueOnce(new Error("boom"));
	socket.open();
	socket.receive({ type: "joined" });
	await flush();
	expect(onEnd).toHaveBeenCalledWith(
		new Error("Couldn’t establish the call"),
	);
	expect(peer.closed).toBe(true);
});
