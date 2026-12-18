import { describe, expect, it } from "vitest";

import { versionOccurrences } from "./version-occurrences";

describe("Nightgilt version sources", () => {
	it("keeps the App Store marketing version stable and the build number separate from Android", () => {
		const copies = versionOccurrences({
			version: "0.5.4-dev",
			code: 12000,
			iosBuildNumber: "12024",
		});
		expect(
			copies
				.filter(
					(entry) => entry.file === "src-tauri/tauri.ios.conf.json",
				)
				.map((entry) => entry.literal),
		).toEqual(['"version": "0.5.4"', '"bundleVersion": "12024"']);
		expect(copies).toContainEqual({
			file: "src-tauri/tauri.conf.json",
			literal: '"versionCode": 12000',
		});
		for (const file of [
			"src-tauri/gen/apple/open-grind_iOS/Info.plist",
			"src-tauri/gen/apple/NotificationService/Info.plist",
		]) {
			expect(
				copies
					.filter((entry) => entry.file === file)
					.map(({ literal }) => literal),
			).toEqual([
				"<key>CFBundleShortVersionString</key>\n\t<string>0.5.4</string>",
				"<key>CFBundleVersion</key>\n\t<string>12024</string>",
			]);
		}
	});
});
