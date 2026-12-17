import z from "zod";

import {
	SAVED_THEME_LIMIT,
	type SavedTheme,
	savedThemeSchema,
} from "./appearance";

const format = "nightgilt-theme-presets";
export const THEME_BACKUP_MAX_CHARS = 8192;
const portableTheme = savedThemeSchema.omit({ id: true }).strict();
type PortableTheme = z.infer<typeof portableTheme>;
const backup = z
	.object({
		format: z.literal(format),
		version: z.literal(1),
		themes: portableTheme.array().min(1).max(SAVED_THEME_LIMIT),
	})
	.strict();

function portable({
	name,
	accent,
	background,
	glass,
}: PortableTheme): PortableTheme {
	return {
		name,
		accent: accent.toLowerCase(),
		background: background.toLowerCase(),
		glass: glass.toLowerCase(),
	};
}

export function exportThemeBackup(themes: readonly SavedTheme[]): string {
	return JSON.stringify(
		backup.parse({ format, version: 1, themes: themes.map(portable) }),
		null,
		2,
	);
}

export function parseThemeBackup(text: string): PortableTheme[] {
	if (text.length > THEME_BACKUP_MAX_CHARS) throw new RangeError();
	return backup.parse(JSON.parse(text)).themes.map(portable);
}

export function newBackupThemes(
	current: readonly SavedTheme[],
	incoming: readonly PortableTheme[],
) {
	const keys = new Set(
		current.map((theme) => JSON.stringify(portable(theme))),
	);
	return incoming.filter((theme) => {
		const key = JSON.stringify(portable(theme));
		if (keys.has(key)) return false;
		keys.add(key);
		return true;
	});
}

export function mergeThemeBackup(
	current: readonly SavedTheme[],
	incoming: readonly PortableTheme[],
	createId: () => string = () => crypto.randomUUID(),
): SavedTheme[] {
	const additions = newBackupThemes(current, incoming);
	if (current.length + additions.length > SAVED_THEME_LIMIT)
		throw new RangeError();
	return [
		...current,
		...additions.map((theme) => ({ ...theme, id: createId() })),
	];
}
