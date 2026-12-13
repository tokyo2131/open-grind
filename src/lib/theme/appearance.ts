import z from "zod";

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
	nightgilt: { accent: "#f5c451", background: "#100e0c", glass: "#fff4d6" },
	ink: { accent: "#f4f1ea", background: "#09090b", glass: "#ffffff" },
	violet: { accent: "#c4b5fd", background: "#110c18", glass: "#efe7ff" },
	tide: { accent: "#7dd3fc", background: "#071018", glass: "#e6f6ff" },
} as const satisfies Record<Exclude<AppearancePreset, "custom">, ThemeColors>;

export const DEFAULT_APPEARANCE = {
	preset: "nightgilt" as const,
	...PRESET_COLORS.nightgilt,
};

const hex = z.string().regex(HEX);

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
	})
	.catch({ ...DEFAULT_APPEARANCE })
	.default({ ...DEFAULT_APPEARANCE });

export type Appearance = z.infer<typeof appearanceSchema>;

export function colorsOf(appearance: Appearance): ThemeColors {
	if (appearance.preset === "custom") {
		return {
			accent: appearance.accent,
			background: appearance.background,
			glass: appearance.glass,
		};
	}
	return PRESET_COLORS[appearance.preset];
}

export function appearanceForPreset(
	preset: Exclude<AppearancePreset, "custom">,
): Appearance {
	return { preset, ...PRESET_COLORS[preset] };
}

function channel(hexColor: string, offset: number): number {
	return Number.parseInt(hexColor.slice(offset, offset + 2), 16);
}

export function isLight(hexColor: string): boolean {
	const red = channel(hexColor, 1);
	const green = channel(hexColor, 3);
	const blue = channel(hexColor, 5);
	return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255 > 0.62;
}

export function foregroundFor(hexColor: string): string {
	return isLight(hexColor) ? "#1a140c" : "#f7f4ee";
}

const THEME_PROPERTIES = [
	"--background",
	"--card",
	"--popover",
	"--primary",
	"--accent",
	"--ring",
	"--glass",
	"--primary-foreground",
	"--accent-foreground",
	"--foreground",
	"--muted-foreground",
	"--card-foreground",
	"--popover-foreground",
] as const;

export function applyAppearance(appearance: Appearance): void {
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	if (appearance.preset === "nightgilt") {
		for (const property of THEME_PROPERTIES)
			root.style.removeProperty(property);
		return;
	}
	const colors = colorsOf(appearance);
	const lightBackground = isLight(colors.background);
	root.style.setProperty("--background", colors.background);
	root.style.setProperty(
		"--card",
		`color-mix(in oklab, ${colors.background} 72%, ${colors.glass})`,
	);
	root.style.setProperty("--popover", colors.background);
	root.style.setProperty("--primary", colors.accent);
	root.style.setProperty("--accent", colors.accent);
	root.style.setProperty("--ring", colors.accent);
	root.style.setProperty("--glass", colors.glass);
	root.style.setProperty(
		"--primary-foreground",
		foregroundFor(colors.accent),
	);
	root.style.setProperty("--accent-foreground", foregroundFor(colors.accent));
	root.style.setProperty(
		"--foreground",
		lightBackground ? "#16130f" : "#f7f4ee",
	);
	root.style.setProperty(
		"--muted-foreground",
		lightBackground ? "#4a4338" : "#c8bfb0",
	);
	root.style.setProperty(
		"--card-foreground",
		lightBackground ? "#16130f" : "#f7f4ee",
	);
	root.style.setProperty(
		"--popover-foreground",
		lightBackground ? "#16130f" : "#f7f4ee",
	);
}
