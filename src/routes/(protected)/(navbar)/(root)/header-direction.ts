import { TOP_SLOP_PX } from "#lib/util/scroll.ts";

export const DIRECTION_THRESHOLD = 20;
/** Matches the .browse-header grid-template-rows transition, plus a frame. */
export const HEADER_SETTLE_MS = 260;
/** Within this distance of the end, a shrinking scroll range is not a scroll up. */
export const BOTTOM_SLOP_PX = 4;

export type HeaderDirection = {
	hidden: boolean;
	anchor: number;
	/** performance.now() until which header-driven layout is still moving. */
	settleUntil: number;
};

/**
 * Decide whether the iOS Browse header is collapsed after a scroll.
 *
 * Collapsing or expanding the header changes the grid scroller's height, which
 * on its own moves scrollTop (WebKit clamps it at the end of the list) and
 * fires scroll events. Treating those as user scrolls re-expanded the header,
 * which shrank the scroller again, and so on: the header looped. While the
 * header's own transition settles, and while the user is pinned at the end of
 * the list, layout-driven movement only re-anchors.
 */
export function nextHeaderDirection({
	state,
	top,
	maxTop,
	now,
	gliding = false,
	headerFocused = false,
}: {
	state: HeaderDirection;
	top: number;
	maxTop: number;
	now: number;
	gliding?: boolean;
	headerFocused?: boolean;
}): HeaderDirection {
	if (top <= TOP_SLOP_PX) {
		return {
			hidden: false,
			anchor: top,
			settleUntil: state.hidden ? now + HEADER_SETTLE_MS : state.settleUntil,
		};
	}
	if (gliding || now < state.settleUntil) return { ...state, anchor: top };
	if (state.hidden) {
		const anchor = Math.max(state.anchor, top);
		if (anchor - top < DIRECTION_THRESHOLD) return { ...state, anchor };
		// The range shrank under a user resting at the end of the list.
		if (top >= maxTop - BOTTOM_SLOP_PX) return { ...state, anchor: top };
		return { hidden: false, anchor: top, settleUntil: now + HEADER_SETTLE_MS };
	}
	const anchor = Math.min(state.anchor, top);
	if (top - anchor < DIRECTION_THRESHOLD || headerFocused)
		return { ...state, anchor };
	return { hidden: true, anchor: top, settleUntil: now + HEADER_SETTLE_MS };
}
