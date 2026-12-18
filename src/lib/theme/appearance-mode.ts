import z from "zod";

import { type Appearance, PRESET_COLORS, type ThemeColors } from "./appearance";

export const APPEARANCE_MODES = ["light", "dark", "system", "palette"] as const;
export const appearanceModeSchema = z
	.enum(APPEARANCE_MODES)
	.catch("palette")
	.default("palette");
export type AppearanceMode = z.infer<typeof appearanceModeSchema>;

const lightColors: ThemeColors = {
	accent: "#e7b900",
	background: "#f9f7f2",
	glass: "#ffffff",
};

function systemDarkQuery(): MediaQueryList | undefined {
	return globalThis.matchMedia?.("(prefers-color-scheme: dark)");
}

// A presentation override, never a preference update. Saved themes and the
// active palette remain untouched while a quick mode is displayed.
export function effectiveAppearance(
	appearance: Appearance,
	mode: AppearanceMode = "palette",
	systemDark?: boolean,
): Appearance {
	if (mode === "palette") return appearance;
	const dark =
		mode === "dark" ||
		(mode === "system" &&
			(systemDark ?? systemDarkQuery()?.matches ?? true));
	return {
		...appearance,
		preset: "custom",
		...(dark ? PRESET_COLORS.nightgilt : lightColors),
	};
}

export function watchSystemAppearance(
	onChange: (dark: boolean) => void,
): () => void {
	const query = systemDarkQuery();
	const update = () => onChange(query?.matches ?? true);
	update();
	query?.addEventListener("change", update);
	return () => query?.removeEventListener("change", update);
}
