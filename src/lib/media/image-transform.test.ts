import { describe, expect, it, vi } from "vitest";

import { transformImageDataUrl } from "./image-transform";

describe("transformImageDataUrl", () => {
	it("rotates a photo clockwise", async () => {
		const image = {
			naturalWidth: 4,
			naturalHeight: 2,
			decode: () => Promise.resolve(),
			src: "",
		};
		vi.stubGlobal(
			"Image",
			class {
				naturalWidth = 4;
				naturalHeight = 2;
				src = "";
				decode = () => Promise.resolve();
			},
		);
		const canvas = {
			width: 0,
			height: 0,
			getContext: () => ({
				translate: vi.fn(),
				scale: vi.fn(),
				rotate: vi.fn(),
				drawImage: vi.fn(),
			}),
			toBlob: (callback: (blob: Blob) => void) =>
				callback(new Blob(["jpeg"], { type: "image/jpeg" })),
		};
		vi.spyOn(document, "createElement").mockReturnValue(
			canvas as unknown as HTMLCanvasElement,
		);
		vi.stubGlobal(
			"FileReader",
			class {
				result = "data:image/jpeg;base64,QQ==";
				onload: (() => void) | null = null;
				onerror: (() => void) | null = null;
				readAsDataURL() {
					this.onload?.();
				}
			},
		);

		const result = await transformImageDataUrl(
			"data:image/png;base64,AA==",
			"rotateCw",
		);
		expect(result.width).toBe(2);
		expect(result.height).toBe(4);
		expect(image.naturalWidth).toBe(4);
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});
});
