// Register §21 "independent design system": colour belongs in tokens
// (src/layout.css, src/lib/theme/palette.ts), not in components. A hex colour
// written straight into a .svelte file bypasses the user's theme. Neutral
// black/white shadows and masks are allowed, as are var(--x, #fallback).

const HEX = /(?<![&\w])#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
const NEUTRAL = /^(0{3,4}|f{3,4}|0{6}|f{6}|0{8}|f{8})$/i;

export const chromaticHexLiterals = (text: string): string[] =>
	text
		.replace(/var\(\s*--[\w-]+\s*,[^)]*\)/g, "")
		.replace(/\{#(each|if|snippet|key|await)\b/g, "")
		.match(HEX)
		?.filter((h) => !NEUTRAL.test(h.slice(1))) ?? [];

// Files that already carry a chromatic literal; remove on fix, never add.
export const COLOUR_LITERAL_BASELINE = [
	"src/lib/components/location-chooser/GeoMap.svelte",
	"src/routes/auth/password-reset/ForgotPasswordForm.svelte",
	"src/routes/auth/sign-up/RegisterForm.svelte",
];

export const colourLiteralViolations = (
	files: { path: string; text: string }[],
) =>
	files
		.filter(
			(f) =>
				f.path.endsWith(".svelte") &&
				!COLOUR_LITERAL_BASELINE.includes(f.path),
		)
		.filter((f) => chromaticHexLiterals(f.text).length > 0)
		.map((f) => `${f.path}: ${chromaticHexLiterals(f.text).join(", ")}`);
