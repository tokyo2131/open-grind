export async function nextCameraTrack({
	facing,
}: {
	facing: "user" | "environment";
}): Promise<{
	facing: "user" | "environment";
	track: MediaStreamTrack;
	stream: MediaStream;
} | null> {
	if (!navigator.mediaDevices?.getUserMedia) return null;
	const nextFacing = facing === "user" ? "environment" : "user";
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: false,
		video: { facingMode: nextFacing },
	});
	const track = stream.getVideoTracks()[0];
	if (!track) {
		for (const item of stream.getTracks()) item.stop();
		return null;
	}
	return { facing: nextFacing, track, stream };
}
