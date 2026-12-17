/**
 * Nightgilt is a fork of Open Grind. The inherited in-app updater downloads the
 * app itself from upstream Open Grind releases, which would replace Nightgilt
 * with upstream Open Grind on Android and desktop. App self-updates are off
 * unless a build sets NIGHTGILT_UPSTREAM_UPDATER=1 (and compiles the Rust side
 * with the `upstream-updater` Cargo feature). Add-on components are separate
 * packages and are not affected. See docs/audit/updater.md.
 */
export const NIGHTGILT_INSTALLER = "nightgilt";

export function upstreamAppUpdaterEnabled(): boolean {
	return import.meta.env.NIGHTGILT_UPSTREAM_UPDATER === "1";
}
