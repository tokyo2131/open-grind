import type { SupportedPlatform } from "./os";

export type IconSelection = "confirm-restart" | "apply";

export function iconSelection(
	platform: SupportedPlatform,
	renameNeedsAdmin: boolean,
): IconSelection {
	switch (platform) {
		case "android":
			return "confirm-restart";
		case "macos":
			return renameNeedsAdmin ? "apply" : "confirm-restart";
		case "ios":
		case "linux":
		case "windows":
			return "apply";
	}
}

export function iosSwitchesIconOnly(platform: SupportedPlatform): boolean {
	return platform === "ios";
}
