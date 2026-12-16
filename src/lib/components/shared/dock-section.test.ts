import { beforeEach, describe, expect, it } from "vitest";

import {
	dockSectionForRoute,
	dockTabForRoute,
	resetDockSection,
} from "./dock-section.ts";

beforeEach(resetDockSection);

describe("dockTabForRoute", () => {
	it.each([
		["/(protected)/(navbar)/(root)", "browse"],
		["/(protected)/(navbar)/right-now", "activity"],
		["/(protected)/(navbar)/interest/taps", "activity"],
		["/(protected)/(navbar)/interest/views", "activity"],
		["/(protected)/chat", "inbox"],
		["/(protected)/chat/[conversationId]", "inbox"],
		["/(protected)/(navbar)/settings/(me)", "you"],
		["/(protected)/(navbar)/settings/(subpage)/app/display", "you"],
		["/(protected)/(navbar)/settings/(subpage)/account/blocked", "you"],
		["/(protected)/(navbar)/settings/(subpage)/albums/[albumId]", "you"],
	])("maps %s to %s", (route, tab) => {
		expect(dockTabForRoute(route)).toBe(tab);
	});

	it("leaves shared and unknown routes unassigned", () => {
		expect(dockTabForRoute("/(protected)/(navbar)/profile/[profileId]")).toBeNull();
		expect(dockTabForRoute(null)).toBeNull();
		expect(dockTabForRoute("/(protected)/(navbar)/settingsx")).toBeNull();
	});
});

describe("dockSectionForRoute", () => {
	it("keeps the tab a profile was opened from selected", () => {
		expect(dockSectionForRoute("/(protected)/chat")).toBe("inbox");
		expect(
			dockSectionForRoute("/(protected)/(navbar)/profile/[profileId]"),
		).toBe("inbox");
		expect(dockSectionForRoute("/(protected)/(navbar)/interest/taps")).toBe(
			"activity",
		);
		expect(
			dockSectionForRoute("/(protected)/(navbar)/profile/[profileId]"),
		).toBe("activity");
	});

	it("always selects exactly one tab, defaulting to Browse", () => {
		expect(dockSectionForRoute(undefined)).toBe("browse");
	});
});
