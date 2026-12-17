import z from "zod";

import { type UnitSystem, unitSystemSchema } from "#lib/util/units.ts";
import {
	type Appearance,
	APPEARANCE_PRESETS,
	colorsOf,
	PRESET_COLORS,
} from "./appearance";
import { APPEARANCE_MODES, type AppearanceMode } from "./appearance-mode";

const format = "nightgilt-display-settings";
export const DISPLAY_BACKUP_MAX_CHARS = 1024;
const hex = z
	.string()
	.regex(/^#[0-9a-f]{6}$/i)
	.toLowerCase();
const paletteSchema = z.union([
	z.strictObject({ preset: z.enum(APPEARANCE_PRESETS).exclude(["custom"]) }),
	z.strictObject({
		preset: z.literal("custom"),
		accent: hex,
		background: hex,
		glass: hex,
	}),
]);
const backup = z.strictObject({
	format: z.literal(format),
	version: z.literal(1),
	mode: z.enum(APPEARANCE_MODES),
	units: unitSystemSchema,
	palette: paletteSchema,
});
type DisplayBackup = z.infer<typeof backup>;
type DisplaySettings = {
	appearance: Appearance;
	appearanceMode: AppearanceMode;
	units: UnitSystem;
};

function portablePalette(appearance: Appearance): DisplayBackup["palette"] {
	return paletteSchema.parse(
		appearance.preset === "custom"
			? { preset: "custom", ...colorsOf(appearance) }
			: { preset: appearance.preset },
	);
}

export function exportDisplayBackup(current: DisplaySettings): string {
	return JSON.stringify(
		backup.parse({
			format,
			version: 1,
			mode: current.appearanceMode,
			units: current.units,
			palette: portablePalette(current.appearance),
		}),
		null,
		2,
	);
}

export function parseDisplayBackup(text: string): DisplayBackup {
	if (text.length > DISPLAY_BACKUP_MAX_CHARS) throw new RangeError();
	return backup.parse(JSON.parse(text));
}

export function displayBackupPatch(
	current: DisplaySettings,
	{ mode, units, palette }: DisplayBackup,
) {
	const paletteChanged =
		JSON.stringify(palette) !==
		JSON.stringify(portablePalette(current.appearance));
	const appearance = paletteChanged
		? {
				...current.appearance,
				preset: palette.preset,
				...(palette.preset === "custom"
					? {
							accent: palette.accent,
							background: palette.background,
							glass: palette.glass,
						}
					: PRESET_COLORS[palette.preset]),
				activeThemeId: null,
			}
		: current.appearance;
	return {
		appearance,
		appearanceMode: mode,
		units,
		systemUnitsPending: false,
	};
}
