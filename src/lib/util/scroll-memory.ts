import type { Attachment } from "svelte/attachments";

import {
	accountEpoch,
	isAccountEpochCurrent,
	registerAccountCache,
} from "#lib/api/account-caches.ts";

/**
 * Scroll offsets remembered per screen for the life of the app session.
 * Screens with their own list state (Browse, Activity, Inbox) keep scrollY on
 * that state; this is the shared fallback for screens without one, such as
 * the You tab, so every tab returns where it was left.
 */
const offsets = new Map<string, number>();

const MAX_RESTORE_FRAMES = 30;

export function rememberedScrollTop(key: string): number {
	return offsets.get(key) ?? 0;
}

export function forgetScroll(key?: string): void {
	if (key === undefined) offsets.clear();
	else offsets.delete(key);
}
registerAccountCache({ reset: () => forgetScroll() });

/**
 * Restores the scroller to the offset it had when this screen was last
 * shown, then keeps the offset current while the user scrolls. Content can
 * still be laying out on the first frame, so the restore retries for a few
 * frames until the scroller is tall enough, and stops as soon as the user
 * scrolls by themselves.
 */
export function scrollMemory(key: string): Attachment<HTMLElement> {
	return (scroller) => {
		const epoch = accountEpoch();
		const saved = offsets.get(key) ?? 0;
		let restoring = saved > 0;
		let frame = 0;
		let handle: number | undefined;

		const tryRestore = () => {
			handle = undefined;
			if (!restoring || !isAccountEpochCurrent(epoch)) return;
			const reachable = scroller.scrollHeight - scroller.clientHeight;
			// jsdom and a laid-out scroller both accept the write; a real one
			// clamps it, so retry until it lands or we run out of frames.
			scroller.scrollTop = saved;
			if (
				Math.abs(scroller.scrollTop - saved) < 1 ||
				(reachable >= saved && reachable > 0) ||
				++frame >= MAX_RESTORE_FRAMES
			) {
				restoring = false;
				return;
			}
			handle = requestAnimationFrame(tryRestore);
		};

		const stopRestoring = () => {
			restoring = false;
		};
		const save = () => {
			if (restoring || !isAccountEpochCurrent(epoch)) return;
			offsets.set(key, scroller.scrollTop);
		};

		if (restoring) tryRestore();
		scroller.addEventListener("scroll", save, { passive: true });
		scroller.addEventListener("touchstart", stopRestoring, {
			passive: true,
		});
		scroller.addEventListener("wheel", stopRestoring, { passive: true });
		return () => {
			if (handle !== undefined) cancelAnimationFrame(handle);
			// If this screen disappears mid-restore, its temporary scroll
			// range might still be clamped. Do not replace the saved position.
			save();
			restoring = false;
			scroller.removeEventListener("scroll", save);
			scroller.removeEventListener("touchstart", stopRestoring);
			scroller.removeEventListener("wheel", stopRestoring);
		};
	};
}
