import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
	buildNumberMismatches,
	collectSources,
	confBuildNumber,
	plistBuildNumber,
	projectYmlBuildNumbers,
} from "./ios-build-number";

const root = path.join(import.meta.dirname, "../..");

describe("iOS build number parsing", () => {
	it("reads the conf, plist and project.yml forms", () => {
		expect(
			confBuildNumber('{"bundle":{"iOS":{"bundleVersion":"12024"}}}'),
		).toBe("12024");
		expect(
			plistBuildNumber(
				"<key>CFBundleVersion</key>\n\t<string>12021</string>",
			),
		).toBe("12021");
		expect(
			projectYmlBuildNumbers(
				'        CFBundleVersion: &bundleVersion "12008"\n        CFBundleVersion: *bundleVersion\n',
			),
		).toEqual(["12008"]);
	});

	it("reports each file that disagrees", () => {
		expect(
			buildNumberMismatches("12024", [
				{ file: "a", value: "12024" },
				{ file: "b", value: "12021" },
				{ file: "c", value: undefined },
			]),
		).toEqual([
			"b: CFBundleVersion is 12021, expected 12024",
			"c: CFBundleVersion is missing, expected 12024",
		]);
		expect(buildNumberMismatches(undefined, [])).toHaveLength(1);
	});
});

describe("the checked-in iOS project", () => {
	it("uses one build number everywhere", () => {
		const { expected, sources } = collectSources((f) =>
			readFileSync(path.join(root, f), "utf8"),
		);
		expect(expected).toBe("12024");
		expect(buildNumberMismatches(expected, sources)).toEqual([]);
	});
});
