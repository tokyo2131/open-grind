/**
 * Chat text sizing. Message text reads at the iOS body size (17 pt at the
 * default text size) rather than the 16 px page default, and a message made
 * only of one to three emoji is shown large, the way Messages shows it.
 * Everything is in rem so the system text size still scales it.
 */
export type MessageTypography = "body" | "emoji";

export const JUMBO_EMOJI_MAX = 3;

const KEYCAP = /^[#*0-9]\uFE0F?\u20E3$/u;
const PICTOGRAPH = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
// Joiners, variation selectors, skin tones, tags and keycap marks that ride
// inside an emoji grapheme.
const EMOJI_PART =
	/^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200d|\ufe0e|\ufe0f|[\u{e0020}-\u{e007f}])+$/u;

const segmenter =
	typeof Intl !== "undefined" && "Segmenter" in Intl
		? new Intl.Segmenter(undefined, { granularity: "grapheme" })
		: null;

function graphemes(text: string): string[] {
	if (segmenter) return Array.from(segmenter.segment(text), (s) => s.segment);
	return Array.from(text);
}

export function messageTypography(text: string): MessageTypography {
	const trimmed = text.replace(/\s+/gu, "");
	if (trimmed.length === 0) return "body";
	const parts = graphemes(trimmed);
	if (parts.length > JUMBO_EMOJI_MAX) return "body";
	return parts.every(
		(part) =>
			KEYCAP.test(part) ||
			(PICTOGRAPH.test(part) && EMOJI_PART.test(part)),
	)
		? "emoji"
		: "body";
}
