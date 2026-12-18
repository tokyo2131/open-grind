import {
	describeMediaFailure,
	mediaFailure,
} from "#lib/platform/media-failure.ts";

export type MediaDimensions = { width: number; height: number };

async function imageLoadFailure(url: string): Promise<Error> {
	const failure = describeMediaFailure(await mediaFailure(url));
	return new Error(`Failed to load image (${failure})`);
}

export async function measureImage(
	url: string,
	{ signal }: { signal?: AbortSignal } = {},
): Promise<MediaDimensions> {
	signal?.throwIfAborted();
	const img = document.createElement("img");
	const listeners = new AbortController();
	const options = { once: true, signal: listeners.signal };
	try {
		await new Promise<void>((resolve, reject) => {
			const fail = () => {
				if (!signal?.aborted) void imageLoadFailure(url).then(reject);
			};
			signal?.addEventListener(
				"abort",
				() =>
					reject(
						new DOMException(
							"Image loading was cancelled.",
							"AbortError",
						),
					),
				options,
			);
			img.addEventListener("load", () => resolve(), options);
			img.addEventListener("error", fail, options);
			img.src = url;
			if (img.complete) {
				if (img.naturalWidth > 0) resolve();
				else fail();
			}
		});
		signal?.throwIfAborted();
		return { width: img.naturalWidth, height: img.naturalHeight };
	} finally {
		listeners.abort();
		if (signal?.aborted) img.removeAttribute("src");
		img.remove();
	}
}
