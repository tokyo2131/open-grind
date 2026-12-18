// @vitest-environment jsdom

import PhotoSwipeLightbox from "photoswipe/lightbox";
import { afterEach, describe, expect, it, vi } from "vitest";

import { openLightbox } from "./index";

afterEach(() => vi.restoreAllMocks());

describe("retiring an opening photo viewer", () => {
	it("conceals its content immediately and removes it after abort", async () => {
		const started = vi.spyOn(PhotoSwipeLightbox.prototype, "loadAndOpen");
		const owner = new AbortController();
		try {
			await openLightbox({
				items: [
					{
						src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
						width: 400,
						height: 400,
					},
				],
				animation: "zoom",
				signal: owner.signal,
				onClosed: () => {},
			});
			const lightbox = started.mock.contexts[0] as PhotoSwipeLightbox;
			await vi.waitFor(() =>
				expect(lightbox.pswp?.opener.isOpening).toBe(true),
			);
			const old = lightbox.pswp?.element;
			expect(old).toBeTruthy();
			owner.abort();
			if (old?.isConnected) {
				expect(old.style.visibility).toBe("hidden");
				expect(old.inert).toBe(true);
				expect(old.getAttribute("aria-hidden")).toBe("true");
			}
			await vi.waitFor(() => expect(old?.isConnected).toBe(false), {
				timeout: 2000,
			});
		} finally {
			owner.abort();
			const lightbox = started.mock.contexts[0] as
				| PhotoSwipeLightbox
				| undefined;
			if (lightbox?.pswp?.opener.isOpening)
				lightbox.pswp.on("openingAnimationEnd", () =>
					queueMicrotask(() => lightbox.destroy()),
				);
			else lightbox?.destroy();
		}
	});
});
