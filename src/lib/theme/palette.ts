import type { ThemeColors } from "./appearance";
import { contrast, luminance, mix, readableAccent, readableForeground } from "./contrast";

function readableOnAll(color: string, foreground: string, surfaces: string[]): string {
	for (let step = 0; step <= 100; step++) {
		const candidate = mix(color, foreground, step / 100);
		if (surfaces.every((surface) => contrast(candidate, surface) >= 4.5)) return candidate;
	}
	return foreground;
}

export function themeTokens({ background, accent, glass }: ThemeColors): Record<string, string> {
	const foreground = readableForeground(background);
	const safeSurface = (strength: number) => {
		const candidate = mix(background, foreground, strength);
		return contrast(candidate, foreground) >= 4.5 ? candidate : mix(background, luminance(foreground) > luminance(background) ? "#000000" : "#ffffff", strength);
	};
	const surface = safeSurface(0.065);
	const secondary = safeSurface(0.13);
	const surfaces = [background, surface, secondary];
	const mutedText = readableOnAll(mix(foreground, background, 0.28), foreground, surfaces);
	const accentText = readableOnAll(accent, foreground, surfaces);
	const glassSurface = mix(surface, glass, 0.10);
	const dockForeground = readableForeground(glassSurface);
	const dockActive = mix(glassSurface, dockForeground, 0.09);
	const activeSurface = contrast(dockForeground, dockActive) >= 4.5 ? dockActive : glassSurface;
	return {
		"--background": background, "--foreground": foreground,
		"--card": surface, "--card-foreground": foreground,
		"--popover": surface, "--popover-foreground": foreground,
		// Selected Inbox controls use neutral inverse surfaces, not the warm text tint.
		"--inbox-selected-fill": luminance(foreground) > 0.5 ? "#ffffff" : "#000000",
		"--primary": accent, "--primary-foreground": readableForeground(accent),
		"--accent": accent, "--accent-foreground": readableForeground(accent),
		"--accent-text": accentText, "--ring": accentText, "--focus-ring": accentText,
		"--glass": glass, "--glass-surface": glassSurface,
		"--dock-foreground": dockForeground, "--dock-active": activeSurface,
		"--dock-accent": readableOnAll(accent, dockForeground, [glassSurface, activeSurface]),
		"--secondary": secondary, "--secondary-foreground": foreground,
		"--muted": secondary, "--muted-foreground": mutedText,
		"--border": mix(background, foreground, 0.22), "--input": mix(background, foreground, 0.17),
		"--sidebar": surface, "--sidebar-foreground": foreground,
		"--sidebar-primary": accent, "--sidebar-primary-foreground": readableForeground(accent),
		"--sidebar-accent": secondary, "--sidebar-accent-foreground": foreground,
		"--sidebar-border": mix(background, foreground, 0.22), "--sidebar-ring": accentText,
		"--destructive": readableOnAll(luminance(background) > 0.179 ? "#b42318" : "#ff827b", foreground, surfaces),
		"--message-bubble-out": readableAccent(accent, "#000000"),
	};
}
