import { updatePreferences } from "#lib/app-data/preferences.svelte.ts";
import type { Appearance } from "./appearance";

export function savedPalette(appearance: Appearance) {
	const { preset, accent, background, glass, savedThemes, activeThemeId } =
		appearance;
	return {
		preset,
		accent,
		background,
		glass,
		activeThemeId,
		savedThemes: savedThemes.map(
			({ id, name, accent, background, glass }) => ({
				id,
				name,
				accent,
				background,
				glass,
			}),
		),
	};
}

export type SavedPalette = ReturnType<typeof savedPalette>;

export function sameSavedPalette(a: SavedPalette, b: SavedPalette): boolean {
	// savedPalette builds both snapshots with a fixed key and record order.
	return JSON.stringify(a) === JSON.stringify(b);
}

export class PaletteChangedError extends Error {}

export function writeSavedPalette({
	expected,
	next,
	stillCurrent,
}: {
	expected: SavedPalette;
	next: SavedPalette;
	stillCurrent: () => boolean;
}): Promise<void> {
	return updatePreferences((current) => {
		// Compare inside the preference write queue, after any pending writes.
		if (
			!stillCurrent() ||
			!sameSavedPalette(savedPalette(current.appearance), expected)
		)
			throw new PaletteChangedError();
		return { appearance: { ...current.appearance, ...next } };
	});
}
