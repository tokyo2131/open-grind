// Test doubles for the WebRTC and WebSocket globals the calling code uses.
// jsdom and Node have neither RTCPeerConnection nor MediaStream, so these
// stand in for them with just enough behaviour to drive the real call code.
import { vi } from "vitest";

let nextId = 0;

export class FakeTrack {
	id = `track-${++nextId}`;
	enabled = true;
	readyState: "live" | "ended" = "live";
	stop = vi.fn(() => {
		this.readyState = "ended";
	});
	constructor(
		public kind: "audio" | "video",
		public facing?: string,
	) {}
}

export class FakeMediaStream {
	tracks: FakeTrack[];
	constructor(tracks: FakeTrack[] = []) {
		this.tracks = [...tracks];
	}
	getTracks = () => [...this.tracks];
	getAudioTracks = () => this.tracks.filter((t) => t.kind === "audio");
	getVideoTracks = () => this.tracks.filter((t) => t.kind === "video");
	addTrack = (track: FakeTrack) => {
		this.tracks.push(track);
	};
	removeTrack = (track: FakeTrack) => {
		this.tracks = this.tracks.filter((t) => t !== track);
	};
	getTrackById = (id: string) => this.tracks.find((t) => t.id === id) ?? null;
}

export class FakeSender {
	constructor(public track: FakeTrack | null) {}
	replaceTrack = vi.fn((track: FakeTrack | null) => {
		this.track = track;
		return Promise.resolve();
	});
}

export class FakePeerConnection extends EventTarget {
	static instances: FakePeerConnection[] = [];
	connectionState: RTCPeerConnectionState = "new";
	iceGatheringState: RTCIceGatheringState = "complete";
	signalingState: RTCSignalingState = "stable";
	localDescription: { type: string; sdp: string } | null = null;
	remoteDescription: { type: string; sdp: string } | null = null;
	senders: FakeSender[] = [];
	closed = false;
	constructor(public config: RTCConfiguration) {
		super();
		FakePeerConnection.instances.push(this);
	}
	addTrack = vi.fn((track: FakeTrack) => {
		const sender = new FakeSender(track);
		this.senders.push(sender);
		return sender;
	});
	getSenders = () => [...this.senders];
	createOffer = vi.fn(() =>
		Promise.resolve({ type: "offer", sdp: "v=0 offer" }),
	);
	createAnswer = vi.fn(() =>
		Promise.resolve({ type: "answer", sdp: "v=0 answer" }),
	);
	setLocalDescription = vi.fn((d: { type: string; sdp: string }) => {
		this.localDescription = d;
		return Promise.resolve();
	});
	setRemoteDescription = vi.fn((d: { type: string; sdp: string }) => {
		this.remoteDescription = d;
		return Promise.resolve();
	});
	getStats = vi.fn(() => Promise.resolve(new Map()));
	close = vi.fn(() => {
		this.closed = true;
		this.signalingState = "closed";
		this.connectionState = "closed";
	});
	/** Simulate the remote side's media arriving. */
	receive(track: FakeTrack) {
		const event = new Event("track") as Event & { track: FakeTrack };
		event.track = track;
		this.dispatchEvent(event);
	}
	setConnectionState(state: RTCPeerConnectionState) {
		this.connectionState = state;
		this.dispatchEvent(new Event("connectionstatechange"));
	}
}

export class FakeSocket extends EventTarget {
	static OPEN = 1;
	static CLOSED = 3;
	static instances: FakeSocket[] = [];
	readyState = 0;
	sent: string[] = [];
	constructor(public url: URL) {
		super();
		FakeSocket.instances.push(this);
	}
	send = vi.fn((data: string) => {
		this.sent.push(data);
	});
	close = vi.fn(() => {
		if (this.readyState === FakeSocket.CLOSED) return;
		this.readyState = FakeSocket.CLOSED;
		this.dispatchEvent(new Event("close"));
	});
	open() {
		this.readyState = FakeSocket.OPEN;
		this.dispatchEvent(new Event("open"));
	}
	receive(data: unknown) {
		const event = new MessageEvent("message", {
			data: typeof data === "string" ? data : JSON.stringify(data),
		});
		this.dispatchEvent(event);
	}
}

export function installFakeWebRtc() {
	FakePeerConnection.instances = [];
	FakeSocket.instances = [];
	vi.stubGlobal("RTCPeerConnection", FakePeerConnection);
	vi.stubGlobal("MediaStream", FakeMediaStream);
	vi.stubGlobal("WebSocket", FakeSocket);
}

/** Let queued promise continuations (async signalling handlers) run. */
export async function flush() {
	for (let i = 0; i < 10; i++) await Promise.resolve();
}
