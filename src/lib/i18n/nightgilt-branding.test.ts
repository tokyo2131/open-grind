import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import common from "./locales/en/common.json";
import settings from "./locales/en/settings.json";

// Strings an iPhone user of the Nightgilt fork reads in Settings or in
// iOS permission prompts. Upstream attribution (credits, the project's
// website and source links, the separately named helper apps) stays.
const IOS_VISIBLE = {
	"settings.app.discreetAppIcon.description":
		settings.app.discreetAppIcon.description,
	"settings.app.pin.biometrics.permissionReason":
		settings.app.pin.biometrics.permissionReason,
	"common.location.permissionReason": common.location.permissionReason,
	"common.microphone.permissionReason": common.microphone.permissionReason,
};

describe("Nightgilt branding on iOS-visible settings and permission text", () => {
	it.each(Object.entries(IOS_VISIBLE))(
		"%s names Nightgilt, not Open Grind",
		(_key, text) => {
			expect(text).toContain("Nightgilt");
			expect(text).not.toContain("Open Grind");
		},
	);

	it("ships iOS permission prompts that never name Open Grind", () => {
		const plist = readFileSync("src-tauri/Info.ios.plist", "utf8");
		const usage = [
			...plist.matchAll(
				/<key>(NS\w+UsageDescription)<\/key>\s*<string>([^<]*)<\/string>/g,
			),
		];

		expect(usage.length).toBeGreaterThanOrEqual(4);
		for (const [, , text] of usage)
			expect(text).not.toContain("Open Grind");
	});
});
