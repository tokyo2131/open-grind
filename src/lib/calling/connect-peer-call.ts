import { type CallKind, createPeerCall } from "./peer-call.ts";

type Options = {
	relay: URL;
	roomToken: string;
	side: "caller" | "callee";
	kind: CallKind;
	local: MediaStream;
	iceServers: RTCIceServer[];
	onRemoteMedia: (stream: MediaStream) => void;
	onEnd: (error?: Error) => void;
};

export function connectPeerCall(options: Options) {
	const {
		relay,
		roomToken,
		side,
		kind,
		local,
		iceServers,
		onRemoteMedia,
		onEnd,
	} = options;
	const loopback = relay.protocol === "ws:" && relay.hostname === "127.0.0.1";
	if (
		(!loopback && relay.protocol !== "wss:") ||
		relay.username ||
		relay.password ||
		relay.hash ||
		!/^[a-f0-9]{64}$/.test(roomToken)
	)
		throw new Error("Invalid call address or invitation");
	const peer = createPeerCall({ kind, local, iceServers, onRemoteMedia });
	let socket: WebSocket;
	try {
		socket = new WebSocket(relay);
	} catch (error) {
		peer.close();
		throw error;
	}
	let stopped = false;
	let joined = false;
	function finish(error?: Error) {
		if (stopped) return;
		stopped = true;
		socket.close();
		peer.close();
		onEnd(error);
	}
	function send(signal: RTCSessionDescriptionInit) {
		if (!stopped) socket.send(JSON.stringify(signal));
	}
	socket.addEventListener("open", () => socket.send(roomToken));
	socket.addEventListener("error", () =>
		finish(new Error("Couldn’t reach the call service")),
	);
	socket.addEventListener("close", () => finish());
	async function handleMessage({
		data,
	}: MessageEvent<unknown>): Promise<void> {
		if (stopped || typeof data !== "string" || data.length > 50_000) return;
		try {
			const signal: unknown = JSON.parse(data);
			if (
				typeof signal !== "object" ||
				signal === null ||
				!("type" in signal)
			)
				return;
			switch (signal.type) {
				case "joined":
					if (joined) return;
					joined = true;
					if (side === "caller") send(await peer.createOffer());
					break;
				case "offer":
					if (
						side === "callee" &&
						"sdp" in signal &&
						typeof signal.sdp === "string"
					)
						send(
							await peer.answer({
								type: "offer",
								sdp: signal.sdp,
							}),
						);
					break;
				case "answer":
					if (
						side === "caller" &&
						"sdp" in signal &&
						typeof signal.sdp === "string"
					)
						await peer.accept({ type: "answer", sdp: signal.sdp });
					break;
				case "hangup":
					finish();
					break;
			}
		} catch {
			finish(new Error("Couldn’t establish the call"));
		}
	}
	socket.addEventListener("message", (event) => void handleMessage(event));
	return {
		get state() {
			return peer.state;
		},
		getStats: peer.getStats,
		replaceVideoTrack: (track: MediaStreamTrack) =>
			peer.replaceVideoTrack(track),
		hangup() {
			try {
				if (socket.readyState === WebSocket.OPEN)
					socket.send(JSON.stringify({ type: "hangup" }));
			} catch {
				// The relay may close between the ready-state read and the send.
				// Local microphone and camera teardown must not depend on it.
			} finally {
				finish();
			}
		},
	};
}
