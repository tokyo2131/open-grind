import { describe, expect, it } from "vitest";

import { iconSelection, iosSwitchesIconOnly } from "./discreet-icon";

describe("discreet icon selection", () => {
	it("applies an iOS icon immediately and leaves the app name alone", () => {
		expect(iconSelection("ios", false)).toBe("apply");
		expect(iosSwitchesIconOnly("ios")).toBe(true);
	});

	it("confirms before a restart that renames the app", () => {
		expect(iconSelection("android", false)).toBe("confirm-restart");
		expect(iconSelection("macos", false)).toBe("confirm-restart");
		expect(iconSelection("macos", true)).toBe("apply");
		expect(iconSelection("linux", false)).toBe("apply");
		expect(iconSelection("windows", false)).toBe("apply");
		expect(iosSwitchesIconOnly("android")).toBe(false);
	});
});
