// Register §21: presentation (.svelte files and route modules) should reach the
// native backend only through src/lib (platform/, api/, push/, …), never by
// importing @tauri-apps packages directly. Existing direct imports are listed
// in docs/audit/frontend-boundaries.md and frozen here so the count only falls.

export const TAURI_IMPORT =
	/(?:from\s+|import\s*\(\s*)["']@tauri-apps\/[^"']+["']/;

export const isPresentation = (file: string) =>
	file.endsWith(".svelte") ||
	(file.startsWith("src/routes/") &&
		file.endsWith(".ts") &&
		!/\.(test|spec)\.ts$/.test(file));

// Remove an entry when its file stops importing Tauri directly; never add one.
export const TAURI_IN_PRESENTATION_BASELINE = [
	"src/lib/components/feedback/AccountStatusAlert.svelte",
	"src/lib/components/feedback/SessionErrorAlert.svelte",
	"src/routes/(protected)/(navbar)/settings/(me)/+page.svelte",
	"src/routes/(protected)/(navbar)/settings/(subpage)/app/notifications/private-push-test.ts",
	"src/routes/+layout.svelte",
];

export const boundaryViolations = (
	files: { path: string; text: string }[],
	baseline: readonly string[] = TAURI_IN_PRESENTATION_BASELINE,
) =>
	files
		.filter((f) => isPresentation(f.path) && TAURI_IMPORT.test(f.text))
		.map((f) => f.path)
		.filter((p) => !baseline.includes(p))
		.sort();
