import type PhotoSwipeLightbox from "photoswipe/lightbox";

const retiring = new Set<Promise<void>>();
const retired = new WeakSet<object>();

export async function waitForRetiredLightboxes(): Promise<void> {
	while (retiring.size > 0) await Promise.all(retiring);
}

/** Immediately hide media and stop accepting interaction, including while opening. */
export function retireLightbox(lightbox: PhotoSwipeLightbox): void {
	const active = lightbox.pswp;
	if (active && !retired.has(active)) {
		retired.add(active);
		const finished = Promise.withResolvers<void>();
		retiring.add(finished.promise);
		active.on("destroy", () => {
			retiring.delete(finished.promise);
			finished.resolve();
		});
	}
	if (active?.element) {
		active.element.style.visibility = "hidden";
		active.element.inert = true;
		active.element.setAttribute("aria-hidden", "true");
	}
	// PhotoSwipe's close guard refuses destruction during opening. Let the
	// opener finish internally, with its contents still hidden, then remove it.
	if (active?.opener.isOpening) {
		active.on("openingAnimationEnd", () =>
			queueMicrotask(() => active.destroy()),
		);
	}
	lightbox.destroy();
}
