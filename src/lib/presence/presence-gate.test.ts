import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { preferences, pushDeeplinkAheadMock } = vi.hoisted(() => ({
	preferences: {
		loaded: true,
		stayOnline: true,
		incognitoMode: false,
		quietHours: null as null | { startMinute: number; endMinute: number },
	},
	pushDeeplinkAheadMock: vi.fn(() => Promise.resolve(false)),
}));

vi.mock("#lib/app-data/preferences.svelte.ts", () => ({
	preferencesLoaded: () => preferences.loaded,
	preferencesSnapshot: () => preferences,
}));
vi.mock("#lib/push/opening-deeplink.ts", () => ({
	pushDeeplinkAhead: pushDeeplinkAheadMock,
}));

import { showsOnReturn, staysOnline } from "./presence-gate";

beforeEach(() => {
	preferences.loaded = true;
	preferences.stayOnline = true;
	preferences.incognitoMode = false;
	preferences.quietHours = null;
	pushDeeplinkAheadMock.mockResolvedValue(false);
});

afterEach(() => vi.useRealTimers());

describe("staysOnline", () => {
	it("never overrides manual online privacy after the scheduled pause ends", () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		preferences.quietHours = { startMinute: 22 * 60, endMinute: 7 * 60 };
		vi.setSystemTime(new Date(2026, 11, 17, 23));
		expect(staysOnline()).toBe(false);
		vi.setSystemTime(new Date(2026, 11, 18, 7));
		expect(staysOnline()).toBe(true);
		preferences.stayOnline = false;
		expect(staysOnline()).toBe(false);
	});

	it("follows the preference once preferences have loaded", () => {
		expect(staysOnline()).toBe(true);

		preferences.stayOnline = false;

		expect(staysOnline()).toBe(false);
	});

	it("suppresses presence updates when Incognito is enabled", () => {
		preferences.incognitoMode = true;
		expect(staysOnline()).toBe(false);
	});

	it("treats preferences that have not loaded yet as Stay online off", () => {
		preferences.loaded = false;

		expect(staysOnline()).toBe(false);
	});
});

describe("showsOnReturn", () => {
	it("is true only for the screen on show", async () => {
		expect(await showsOnReturn({ viewActive: true })).toBe(true);
		expect(await showsOnReturn({ viewActive: false })).toBe(false);
	});

	it("is false for a return that is opening a notification", async () => {
		pushDeeplinkAheadMock.mockResolvedValue(true);

		expect(await showsOnReturn({ viewActive: true })).toBe(false);
	});
});
