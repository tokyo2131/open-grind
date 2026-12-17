import z from "zod";

import { luminance, readableForeground } from "./contrast";
import { themeTokens } from "./palette";
export { themeTokens } from "./palette";

export const SAVED_THEME_LIMIT = 24;

const HEX = /^#[0-9a-fA-F]{6}$/;
export const APPEARANCE_PRESETS = [
	"nightgilt",
	"ink",
	"violet",
	"tide",
	"custom",
] as const;
export type AppearancePreset = (typeof APPEARANCE_PRESETS)[number];
export type ThemeColors = { accent: string; background: string; glass: string };
export const PRESET_COLORS = {
	nightgilt: { accent: "#ffda32", background: "#0c0c0b", glass: "#ffefc7" },
	ink: { accent: "#f4f1ea", background: "#09090b", glass: "#ffffff" },
	violet: { accent: "#c4b5fd", background: "#110c18", glass: "#efe7ff" },
	tide: { accent: "#7dd3fc", background: "#071018", glass: "#e6f6ff" },
} as const satisfies Record<Exclude<AppearancePreset, "custom">, ThemeColors>;
const hex = z.string().regex(HEX);
export const savedThemeSchema = z.object({
	id: z.string().min(1).max(80),
	name: z.string().trim().min(1).max(32),
	accent: hex,
	background: hex,
	glass: hex,
});
export type SavedTheme = z.infer<typeof savedThemeSchema>;
export const DEFAULT_APPEARANCE = {
	preset: "nightgilt" as const,
	...PRESET_COLORS.nightgilt,
	savedThemes: [] as SavedTheme[],
	activeThemeId: null as string | null,
	nativeGlass: true,
};
export const appearanceSchema = z
	.object({
		preset: z
			.enum(APPEARANCE_PRESETS)
			.catch("nightgilt")
			.default("nightgilt"),
		accent: hex
			.catch(DEFAULT_APPEARANCE.accent)
			.default(DEFAULT_APPEARANCE.accent),
		background: hex
			.catch(DEFAULT_APPEARANCE.background)
			.default(DEFAULT_APPEARANCE.background),
		glass: hex
			.catch(DEFAULT_APPEARANCE.glass)
			.default(DEFAULT_APPEARANCE.glass),
		savedThemes: z
			.array(z.unknown())
			.catch([])
			.default([])
			.transform((entries) => {
				const seen = new Set<string>();
				return entries
					.flatMap((entry) => {
						const parsed = savedThemeSchema.safeParse(entry);
						if (!parsed.success || seen.has(parsed.data.id))
							return [];
						seen.add(parsed.data.id);
						return [parsed.data];
					})
					.slice(0, SAVED_THEME_LIMIT);
			}),
		activeThemeId: z.string().max(80).nullable().catch(null).default(null),
		nativeGlass: z
			.boolean()
			.catch(DEFAULT_APPEARANCE.nativeGlass)
			.default(DEFAULT_APPEARANCE.nativeGlass),
	})
	.catch({ ...DEFAULT_APPEARANCE })
	.default({ ...DEFAULT_APPEARANCE });
export type Appearance = z.infer<typeof appearanceSchema>;

export function colorsOf(
	appearance: Pick<Appearance, "preset" | keyof ThemeColors>,
): ThemeColors {
	return appearance.preset === "custom"
		? {
				accent: appearance.accent,
				background: appearance.background,
				glass: appearance.glass,
			}
		: PRESET_COLORS[appearance.preset];
}
export function appearanceForPreset(
	preset: Exclude<AppearancePreset, "custom">,
	current: Appearance = DEFAULT_APPEARANCE,
): Appearance {
	return {
		...current,
		preset,
		...PRESET_COLORS[preset],
		activeThemeId: null,
	};
}
export function editColors(
	current: Appearance,
	patch: Partial<ThemeColors>,
): Appearance {
	return { ...current, preset: "custom", ...colorsOf(current), ...patch };
}
export function selectSavedTheme(
	current: Appearance,
	theme: SavedTheme,
): Appearance {
	return {
		...current,
		preset: "custom",
		accent: theme.accent,
		background: theme.background,
		glass: theme.glass,
		activeThemeId: theme.id,
	};
}
export function storeTheme(current: Appearance, theme: SavedTheme): Appearance {
	const validated = savedThemeSchema.parse(theme);
	const exists = current.savedThemes.some((item) => item.id === validated.id);
	if (!exists && current.savedThemes.length >= SAVED_THEME_LIMIT)
		throw new Error("Theme limit reached");
	const savedThemes = exists
		? current.savedThemes.map((item) =>
				item.id === validated.id ? validated : item,
			)
		: [...current.savedThemes, validated];
	return selectSavedTheme({ ...current, savedThemes }, validated);
}
export function removeTheme(current: Appearance, id: string): Appearance {
	return {
		...current,
		savedThemes: current.savedThemes.filter((theme) => theme.id !== id),
		activeThemeId:
			current.activeThemeId === id ? null : current.activeThemeId,
	};
}
export function isLight(hex: string): boolean {
	return luminance(hex) > 0.179;
}
export const foregroundFor = readableForeground;

export function applyAppearance(appearance: Appearance): void {
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	const colors = colorsOf(appearance);
	for (const [key, value] of Object.entries(themeTokens(colors)))
		root.style.setProperty(key, value);
	const light = isLight(colors.background);
	root.style.colorScheme = light ? "light" : "dark";
	document.body?.classList.toggle("dark", !light);
}
