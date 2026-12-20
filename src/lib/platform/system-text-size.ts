import { invoke, isTauri } from "@tauri-apps/api/core";

import { currentPlatform } from "#lib/platform/os.ts";
import { remeasureScreenChrome } from "#lib/util/screen-chrome.svelte.ts";

export type TextScaleTier = "default" | "large" | "accessibility";

/**
 * Buckets a Dynamic Type scale the way iOS does: up to xLarge is the default
 * band, xxLarge–xxxLarge is "large", and the AX sizes (≈1.6× and up) are
 * "accessibility". CSS keys on `data-text-scale-tier` so single-line controls
 * can wrap instead of clipping their label at the bigger sizes.
 */
export function textScaleTier(scale: number): TextScaleTier {
	if (!Number.isFinite(scale) || scale < 1.2) return "default";
	return scale < 1.6 ? "large" : "accessibility";
}

/** Android already receives its system text size through the native webview. */
export function installSystemTextSize(): () => void {
	if (!isTauri() || currentPlatform() !== "ios") return () => {};
	const root = document.documentElement;
	let generation = 0;
	let stopped = false;
	let applied: number | undefined;
	const refresh = async () => {
		const ticket = ++generation;
		try {
			const scale = await invoke<number>("native_system_text_scale");
			if (
				stopped ||
				ticket !== generation ||
				!Number.isFinite(scale) ||
				scale < 0.5 ||
				scale > 4
			)
				return;
			const percent = Math.round(scale * 100);
			if (applied === percent) return;
			applied = percent;
			root.style.setProperty("text-size-adjust", `${percent}%`);
			root.style.setProperty("-webkit-text-size-adjust", `${percent}%`);
			root.style.setProperty("--text-scale", String(percent / 100));
			root.dataset.systemTextScale = String(percent / 100);
			root.dataset.textScaleTier = textScaleTier(percent / 100);
			remeasureScreenChrome();
		} catch {
			// Older native builds retain their current webview sizing.
		}
	};
	const onVisible = () => {
		if (document.visibilityState === "visible") void refresh();
	};
	window.addEventListener("focus", onVisible);
	window.addEventListener("resize", onVisible);
	document.addEventListener("visibilitychange", onVisible);
	void refresh();
	return () => {
		stopped = true;
		window.removeEventListener("focus", onVisible);
		window.removeEventListener("resize", onVisible);
		document.removeEventListener("visibilitychange", onVisible);
		if (applied !== undefined) {
			root.style.removeProperty("text-size-adjust");
			root.style.removeProperty("-webkit-text-size-adjust");
			root.style.removeProperty("--text-scale");
			delete root.dataset.systemTextScale;
			delete root.dataset.textScaleTier;
		}
	};
}
