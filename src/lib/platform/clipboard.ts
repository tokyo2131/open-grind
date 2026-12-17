// The one place presentation code reaches the clipboard plugin (register §21:
// components go through src/lib, not straight to @tauri-apps). Loaded lazily so
// the plugin stays out of screens that never copy anything.
export async function copyText(text: string): Promise<void> {
	const clipboard = await import("@tauri-apps/plugin-clipboard-manager");
	await clipboard.writeText(text);
}
