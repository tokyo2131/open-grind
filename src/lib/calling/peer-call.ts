export type CallKind = "voice" | "video";

type CallOptions = {
	kind: CallKind;
	local: MediaStream;
	iceServers: RTCIceServer[];
	onRemoteMedia: (stream: MediaStream) => void;
};

function waitForCandidates(peer: RTCPeerConnection): Promise<void> {
	if (peer.iceGatheringState === "complete") return Promise.resolve();
	return new Promise((resolve, reject) => {
		const cleanup = () => {
			clearTimeout(timeout);
			peer.removeEventListener("icegatheringstatechange", update);
			peer.removeEventListener("signalingstatechange", update);
		};
		const update = () => {
			if (peer.signalingState === "closed") {
				cleanup();
				reject(
					new Error("Call closed before connection setup finished"),
				);
			} else if (peer.iceGatheringState === "complete") {
				cleanup();
				resolve();
			}
		};
		const timeout = setTimeout(() => {
			cleanup();
			reject(new Error("Call network setup timed out"));
		}, 10_000);
		peer.addEventListener("icegatheringstatechange", update);
		peer.addEventListener("signalingstatechange", update);
		update();
	});
}

export function createPeerCall({
	kind,
	local,
	iceServers,
	onRemoteMedia,
}: CallOptions) {
	const audio = local.getAudioTracks();
	const video = kind === "video" ? local.getVideoTracks() : [];
	if (!audio.length || (kind === "video" && !video.length)) {
		throw new Error(
			"The requested call needs an available microphone and, for video, a camera",
		);
	}
	const peer = new RTCPeerConnection({ iceServers });
	const remote = new MediaStream();
	for (const track of [...audio, ...video]) peer.addTrack(track);
	peer.addEventListener("track", ({ track }) => {
		if (track.kind === "video" && kind === "voice") return;
		if (!remote.getTrackById(track.id)) {
			remote.addTrack(track);
			onRemoteMedia(remote);
		}
	});

	async function localDescription(type: "offer" | "answer") {
		const description =
			type === "offer"
				? await peer.createOffer()
				: await peer.createAnswer();
		await peer.setLocalDescription(description);
		await waitForCandidates(peer);
		const selected = peer.localDescription;
		if (selected === null || selected.type !== type)
			throw new Error("Call could not be prepared");
		return { type, sdp: selected.sdp };
	}
	return {
		get state() {
			return peer.connectionState;
		},
		getStats: () => peer.getStats(),
		createOffer: () => localDescription("offer"),
		async answer(offer: RTCSessionDescriptionInit) {
			if (offer.type !== "offer") throw new Error("Expected call offer");
			await peer.setRemoteDescription(offer);
			return localDescription("answer");
		},
		async accept(answer: RTCSessionDescriptionInit) {
			if (answer.type !== "answer")
				throw new Error("Expected call answer");
			await peer.setRemoteDescription(answer);
		},
		async replaceVideoTrack(track: MediaStreamTrack) {
			const sender = peer
				.getSenders()
				.find((candidate) => candidate.track?.kind === "video");
			if (!sender) throw new Error("This call has no camera to switch");
			await sender.replaceTrack(track);
		},
		close() {
			peer.close();
			for (const track of local.getTracks()) track.stop();
			for (const track of remote.getTracks()) track.stop();
		},
	};
}
