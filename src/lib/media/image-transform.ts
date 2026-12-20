export type ImageTransform = "flipH" | "rotateCw";

export async function transformImageDataUrl(
	dataUrl: string,
	transform: ImageTransform,
): Promise<{ dataUrl: string; width: number; height: number; blob: Blob }> {
	const image = new Image();
	image.src = dataUrl;
	await image.decode();
	const sw = image.naturalWidth;
	const sh = image.naturalHeight;
	const canvas = document.createElement("canvas");
	canvas.width = transform === "rotateCw" ? sh : sw;
	canvas.height = transform === "rotateCw" ? sw : sh;
	const ctx = canvas.getContext("2d");
	if (ctx === null) throw new Error("Canvas unavailable");
	ctx.translate(canvas.width / 2, canvas.height / 2);
	if (transform === "flipH") ctx.scale(-1, 1);
	if (transform === "rotateCw") ctx.rotate(Math.PI / 2);
	ctx.drawImage(image, -sw / 2, -sh / 2, sw, sh);
	const blob = await new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(next) =>
				next === null
					? reject(new Error("Could not encode photo"))
					: resolve(next),
			"image/jpeg",
			0.95,
		);
	});
	const nextUrl = await new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === "string") resolve(reader.result);
			else reject(new Error("Unreadable"));
		};
		reader.onerror = () => reject(reader.error ?? new Error("Unreadable"));
		reader.readAsDataURL(blob);
	});
	return {
		dataUrl: nextUrl,
		width: canvas.width,
		height: canvas.height,
		blob,
	};
}
