import { decode, encode } from "@msgpack/msgpack";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultFilters } from "#lib/model/browse/grid/filters.ts";
import { coarsenGeohash, encodeGeohash } from "#lib/model/geohash.ts";
import {
	NATIVE_READ_LIMIT_MS,
	NATIVE_READ_TIMEOUT_MS,
} from "#lib/platform/regional-settings.ts";

const { files, invokeMock, listenMock, storage, toastError } = vi.hoisted(
	() => ({
		files: new Map<string, Uint8Array>(),
		invokeMock: vi.fn(),
		listenMock: vi.fn(),
		storage: { writable: true },
		toastError: vi.fn(),
	}),
);

vi.mock("#lib/app-data/index.ts", () => ({
	existsAppDataFile: (path: string) => Promise.resolve(files.has(path)),
	readAppDataFile: (path: string) => {
		const content = files.get(path);
		return content === undefined
			? Promise.reject(new Error(`No app data file at ${path}`))
			: Promise.resolve(content);
	},
	writeAppDataFileAtomic: ({
		path,
		content,
	}: {
		path: string;
		content: Uint8Array;
	}) => {
		if (!storage.writable) return Promise.reject(new Error("read-only"));
		files.set(path, content);
		return Promise.resolve();
	},
}));

vi.mock("@tauri-apps/api/core", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tauri-apps/api/core")>()),
	invoke: invokeMock,
}));

vi.mock("@tauri-apps/api/event", () => ({ listen: listenMock }));

vi.mock("svelte-sonner", () => ({ toast: { error: toastError } }));

const PREFERENCES = "preferences.data";

async function launch({ system }: { system: () => Promise<unknown> }) {
	vi.resetModules();
	invokeMock.mockImplementation(system);
	const { startRegionalSettings } =
		await import("#lib/platform/regional-settings.ts");
	const started = startRegionalSettings();
	const preferences = await import("#lib/app-data/preferences.svelte.ts");
	return { started, preferences };
}

const systemWith = (settings: object) => () => Promise.resolve(settings);

const usSystemAfter = (ms: number) => () =>
	new Promise((resolve) =>
		setTimeout(
			() => resolve({ locale: "en-US", measurementSystem: "us" }),
			ms,
		),
	);

function stored(): Record<string, unknown> | undefined {
	const content = files.get(PREFERENCES);
	return content === undefined
		? undefined
		: (decode(content) as Record<string, unknown>);
}

beforeEach(() => {
	files.clear();
	storage.writable = true;
	invokeMock.mockReset();
	listenMock.mockReset().mockResolvedValue(() => {});
	toastError.mockReset();
	vi.useRealTimers();
});

describe("units on first run", () => {
	it.each([
		["us", "imperial"],
		["uk", "imperial"],
		["metric", "metric"],
	] as const)(
		"follow a %s measurement system",
		async (measurementSystem, units) => {
			const { preferences } = await launch({
				system: systemWith({ locale: "en-US", measurementSystem }),
			});

			expect((await preferences.getPreferences()).units).toBe(units);
			expect(stored()?.units).toBe(units);
		},
	);

	it("wait for the system read that is still running", async () => {
		const { preferences } = await launch({
			system: () =>
				new Promise((resolve) =>
					setTimeout(
						() =>
							resolve({
								locale: "en-US",
								measurementSystem: "us",
							}),
						50,
					),
				),
		});

		expect((await preferences.getPreferences()).units).toBe("imperial");
	});

	it.each([
		["reports no measurement system", systemWith({ locale: "en-US" })],
		["answers with nothing it can read", systemWith({ units: "us" })],
		["fails", () => Promise.reject(new Error("no plugin"))],
	])("fall back to metric when the system %s", async (_, system) => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const { preferences } = await launch({ system });

		expect((await preferences.getPreferences()).units).toBe("metric");
		expect(stored()?.units).toBe("metric");
	});

	it("wait for a system read that outlasts the startup timeout", async () => {
		vi.useFakeTimers();
		const { started, preferences } = await launch({
			system: () =>
				new Promise((resolve) =>
					setTimeout(
						() =>
							resolve({
								locale: "en-US",
								measurementSystem: "us",
							}),
						NATIVE_READ_TIMEOUT_MS * 4,
					),
				),
		});

		const loaded = preferences.getPreferences();
		await vi.advanceTimersByTimeAsync(NATIVE_READ_TIMEOUT_MS);
		await started;
		await vi.advanceTimersByTimeAsync(NATIVE_READ_TIMEOUT_MS * 3);

		expect((await loaded).units).toBe("imperial");
	});

	it("use metric without storing it when the system never answers", async () => {
		vi.useFakeTimers();
		const { started, preferences } = await launch({
			system: () => new Promise(() => {}),
		});

		const loaded = preferences.getPreferences();
		await vi.advanceTimersByTimeAsync(NATIVE_READ_TIMEOUT_MS);
		await started;
		let settled = false;
		void loaded.then(() => {
			settled = true;
		});
		await vi.advanceTimersByTimeAsync(
			NATIVE_READ_LIMIT_MS - NATIVE_READ_TIMEOUT_MS - 1,
		);
		expect(settled).toBe(false);
		await vi.advanceTimersByTimeAsync(1);

		expect((await loaded).units).toBe("metric");
		expect(files.has(PREFERENCES)).toBe(false);
	});

	it("store the system's units when its read arrives after the wait", async () => {
		vi.useFakeTimers();
		const { started, preferences } = await launch({
			system: usSystemAfter(NATIVE_READ_LIMIT_MS * 2),
		});
		const loaded = preferences.getPreferences();
		await vi.advanceTimersByTimeAsync(NATIVE_READ_LIMIT_MS);
		await started;
		expect((await loaded).units).toBe("metric");

		await vi.advanceTimersByTimeAsync(NATIVE_READ_LIMIT_MS);

		expect((await preferences.getPreferences()).units).toBe("imperial");
		expect(stored()?.units).toBe("imperial");
	});

	it("keep units chosen before a late system read", async () => {
		vi.useFakeTimers();
		const first = await launch({
			system: usSystemAfter(NATIVE_READ_LIMIT_MS * 2),
		});
		const loaded = first.preferences.getPreferences();
		await vi.advanceTimersByTimeAsync(NATIVE_READ_LIMIT_MS);
		await first.started;
		await loaded;
		await first.preferences.setPreferences({ units: "metric" });
		await vi.advanceTimersByTimeAsync(NATIVE_READ_LIMIT_MS);

		expect((await first.preferences.getPreferences()).units).toBe("metric");
		expect(stored()?.units).toBe("metric");

		vi.useRealTimers();
		const next = await launch({
			system: systemWith({ locale: "en-US", measurementSystem: "us" }),
		});

		expect((await next.preferences.getPreferences()).units).toBe("metric");
	});

	it("read the system again on the next launch after it never answered", async () => {
		vi.useFakeTimers();
		const first = await launch({ system: () => new Promise(() => {}) });
		const loaded = first.preferences.getPreferences();
		await vi.advanceTimersByTimeAsync(NATIVE_READ_LIMIT_MS);
		await first.started;
		await loaded;
		await first.preferences.setPreferences({ hapticFeedback: false });

		vi.useRealTimers();
		const next = await launch({
			system: systemWith({ locale: "en-US", measurementSystem: "us" }),
		});

		expect(await next.preferences.getPreferences()).toMatchObject({
			hapticFeedback: false,
			units: "imperial",
		});
		expect(stored()).toMatchObject({
			hapticFeedback: false,
			units: "imperial",
		});
	});

	it("stay as first written when the system changes later", async () => {
		const first = await launch({
			system: systemWith({ locale: "en-US", measurementSystem: "us" }),
		});
		await first.preferences.getPreferences();

		const next = await launch({
			system: systemWith({
				locale: "de-DE",
				measurementSystem: "metric",
			}),
		});

		expect((await next.preferences.getPreferences()).units).toBe(
			"imperial",
		);
	});

	it("still load when the first write fails", async () => {
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});
		storage.writable = false;
		const { preferences } = await launch({
			system: systemWith({ locale: "en-US", measurementSystem: "us" }),
		});

		expect((await preferences.getPreferences()).units).toBe("imperial");
		expect(files.has(PREFERENCES)).toBe(false);
		expect(consoleError).toHaveBeenCalledWith(new Error("read-only"));
		expect(toastError).not.toHaveBeenCalled();
	});
});

describe("stored units", () => {
	it("stay as stored whatever the system uses", async () => {
		files.set(PREFERENCES, encode({ units: "metric" }));
		const { preferences } = await launch({
			system: systemWith({ locale: "en-US", measurementSystem: "us" }),
		});

		expect((await preferences.getPreferences()).units).toBe("metric");
	});

	it("keep today's metric default for settings stored without units", async () => {
		files.set(PREFERENCES, encode({ hapticFeedback: false }));
		const { preferences } = await launch({
			system: systemWith({ locale: "en-US", measurementSystem: "uk" }),
		});

		expect(await preferences.getPreferences()).toMatchObject({
			hapticFeedback: false,
			units: "metric",
		});
	});

	it("survive signing out when they differ from the system's", async () => {
		const us = systemWith({ locale: "en-US", measurementSystem: "us" });
		const first = await launch({ system: us });
		await first.preferences.setPreferences({ units: "metric" });
		await first.preferences.clearAccountPreferences();

		const next = await launch({ system: us });

		expect(files.has(PREFERENCES)).toBe(true);
		expect((await next.preferences.getPreferences()).units).toBe("metric");
	});

	it("survive signing out and a later system change when they match the system's", async () => {
		const first = await launch({
			system: systemWith({ locale: "en-US", measurementSystem: "us" }),
		});
		await first.preferences.setPreferences({ units: "imperial" });
		await first.preferences.clearAccountPreferences();

		const next = await launch({
			system: systemWith({
				locale: "de-DE",
				measurementSystem: "metric",
			}),
		});

		expect((await next.preferences.getPreferences()).units).toBe(
			"imperial",
		);
	});
});

describe("unattended presence", () => {
	it.each([{ stayOnline: false }, { incognitoMode: true }])(
		"stops when %o is requested, before saving",
		async (change) => {
			const { preferences } = await launch({
				system: systemWith({
					locale: "en-US",
					measurementSystem: "us",
				}),
			});
			const { staysOnline } =
				await import("#lib/presence/presence-gate.ts");
			await preferences.hydratePreferences();
			expect(staysOnline()).toBe(true);

			const saving = preferences.setPreferences(change);
			expect(staysOnline()).toBe(false);
			await saving;
			expect(staysOnline()).toBe(false);
		},
	);
});

describe("outgoing read receipts", () => {
	it.each([{ revealMessageRead: false }, { incognitoMode: true }])(
		"stops immediately when %o is requested",
		async (change) => {
			const { preferences } = await launch({
				system: systemWith({
					locale: "en-US",
					measurementSystem: "us",
				}),
			});
			await preferences.setPreferences({ revealMessageRead: true });
			expect(preferences.readReceiptSharingAllowed()).toBe(true);

			const saving = preferences.setPreferences(change);
			expect(preferences.readReceiptSharingAllowed()).toBe(false);
			await saving;
			expect(preferences.readReceiptSharingAllowed()).toBe(false);
		},
	);
});
describe("profile view sharing", () => {
	it.each([{ revealProfileViews: false }, { incognitoMode: true }])(
		"stops immediately when %o is requested, before its disk write",
		async (change) => {
			const { preferences } = await launch({
				system: systemWith({
					locale: "en-US",
					measurementSystem: "us",
				}),
			});
			await preferences.setPreferences({ revealProfileViews: true });
			expect(preferences.profileViewSharingAllowed()).toBe(true);

			const saving = preferences.setPreferences(change);
			expect(preferences.profileViewSharingAllowed()).toBe(false);
			await saving;
			expect(preferences.profileViewSharingAllowed()).toBe(false);
		},
	);

	it("does not carry consent to a new account, but preserves the local pause switch", async () => {
		const first = await launch({
			system: systemWith({ locale: "en-US", measurementSystem: "us" }),
		});
		await first.preferences.setPreferences({
			revealProfileViews: true,
			incognitoMode: true,
		});
		await first.preferences.clearAccountPreferences();
		const next = await launch({
			system: systemWith({ locale: "en-US", measurementSystem: "us" }),
		});
		expect(await next.preferences.getPreferences()).toMatchObject({
			revealProfileViews: false,
			incognitoMode: true,
		});
	});
});

describe("signing out", () => {
	it("drops the account settings and keeps the app settings", async () => {
		const { preferences } = await launch({
			system: systemWith({ locale: "en-US", measurementSystem: "us" }),
		});
		await preferences.setPreferences({
			autoUpdateLocation: true,
			geohash: "u33dc0cpke7v",
			gridSearchFilters: { ...defaultFilters, genders: [1, 2] },
			hapticFeedback: false,
			notificationsEnabled: true,
			stayOnline: false,
			units: "metric",
		});

		await preferences.clearAccountPreferences();

		expect(stored()).toMatchObject({
			autoUpdateLocation: false,
			geohash: null,
			hapticFeedback: false,
			notificationsEnabled: false,
			stayOnline: false,
			units: "metric",
		});
		expect(stored()).not.toHaveProperty("gridSearchFilters");
	});
});

describe("the interface language", () => {
	const system = systemWith({ locale: "de-DE", measurementSystem: "metric" });

	it("starts undecided and is not detected into the first write", async () => {
		const { preferences } = await launch({ system });

		expect(await preferences.getPreferences()).toMatchObject({
			language: null,
			languageSync: null,
		});
		expect(stored()).toMatchObject({ language: null, languageSync: null });
	});

	it("survives signing out", async () => {
		const first = await launch({ system });
		await first.preferences.setPreferences({
			language: "es-419",
			languageSync: { native: "es-419" },
		});
		await first.preferences.clearAccountPreferences();

		const next = await launch({ system });

		expect(await next.preferences.getPreferences()).toMatchObject({
			language: "es-419",
			languageSync: { native: "es-419" },
		});
	});

	it.each([
		["seen with no system language", { native: null }],
		["never seen", null],
	])("keeps a sync state %s apart", async (_, languageSync) => {
		const first = await launch({ system });
		await first.preferences.setPreferences({ languageSync });

		const next = await launch({ system });

		expect((await next.preferences.getPreferences()).languageSync).toEqual(
			languageSync,
		);
		expect(stored()?.languageSync).toEqual(languageSync);
	});

	it("drops stored values it can’t read and keeps the rest", async () => {
		files.set(
			PREFERENCES,
			encode({
				language: "C",
				languageSync: { native: 5 },
				hapticFeedback: false,
			}),
		);
		const { preferences } = await launch({ system });

		expect(await preferences.getPreferences()).toMatchObject({
			language: null,
			languageSync: null,
			hapticFeedback: false,
		});
	});
});

describe("stored location", () => {
	const system = systemWith({ locale: "en-US", measurementSystem: "metric" });

	it("persists the snapped geohash and rewrites a precise one on startup", async () => {
		const precise = encodeGeohash({ lat: 52.5200123, lon: 13.4050456 });
		const coarse = coarsenGeohash(precise);
		expect(coarse).not.toBe(precise);

		const first = await launch({ system });
		await first.preferences.setPreferences({
			geohash: precise,
			hapticFeedback: false,
		});

		expect(stored()?.geohash).toBe(coarse);
		expect((await first.preferences.getPreferences()).geohash).toBe(coarse);
		expect(stored()?.hapticFeedback).toBe(false);

		files.set(
			PREFERENCES,
			encode({ ...(stored() ?? {}), geohash: precise }),
		);
		const next = await launch({ system });

		expect((await next.preferences.getPreferences()).geohash).toBe(coarse);
		expect(stored()?.geohash).toBe(coarse);
		expect(stored()?.hapticFeedback).toBe(false);
	});

	it("leaves a geohash that is already on the grid as it is", async () => {
		const coarse = coarsenGeohash(
			encodeGeohash({ lat: 48.8566, lon: 2.3522 }),
		);
		const { preferences } = await launch({ system });
		await preferences.setPreferences({ geohash: coarse });

		expect(stored()?.geohash).toBe(coarse);
		expect((await preferences.getPreferences()).geohash).toBe(coarse);
	});
});

describe("stored settings that can’t be read", () => {
	it("offer a reset to defaults", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		files.set(PREFERENCES, Uint8Array.of(0xc1));
		const { preferences } = await launch({
			system: systemWith({
				locale: "en-US",
				measurementSystem: "metric",
			}),
		});

		await expect(preferences.getPreferences()).rejects.toThrow();

		expect(toastError).toHaveBeenCalledExactlyOnceWith(
			"Couldn’t load app settings. Reset to defaults?",
			expect.objectContaining({
				action: expect.objectContaining({ label: "Reset" }),
			}),
		);
	});
});

describe("appearance mode", () => {
	it("persists quick mode without altering the active palette or saved themes", async () => {
		const savedTheme = {
			id: "custom",
			name: "Custom",
			accent: "#842723",
			background: "#123456",
			glass: "#ddeeaa",
		};
		const appearance = {
			...savedTheme,
			preset: "custom",
			activeThemeId: savedTheme.id,
			savedThemes: [savedTheme],
			nativeGlass: true,
		};
		files.set(PREFERENCES, encode({ appearance }));
		const system = systemWith({ locale: "en-US", measurementSystem: "us" });
		const { preferences } = await launch({ system });
		const initial = await preferences.getPreferences();
		expect(initial.appearanceMode).toBe("palette");

		for (const appearanceMode of [
			"light",
			"dark",
			"system",
			"palette",
		] as const) {
			await preferences.setPreferences({ appearanceMode });
			expect(stored()?.appearanceMode).toBe(appearanceMode);
			expect(stored()?.appearance).toEqual(initial.appearance);
		}

		await preferences.setPreferences({ appearanceMode: "system" });
		const reopened = await launch({ system });
		expect(await reopened.preferences.getPreferences()).toMatchObject({
			appearanceMode: "system",
			appearance: initial.appearance,
		});
	});
});

describe("hidden Inbox membership", () => {
	it("persists only for the owner and is cleared with sign-out preferences", async () => {
		const system = systemWith({ locale: "en-US", measurementSystem: "us" });
		const first = await launch({ system });
		await first.preferences.hydratePreferences();
		let { LocalHiddenInbox } =
			await import("#lib/chat/local-hidden-inbox.svelte.ts");
		const owner = new LocalHiddenInbox(42);
		const entry = { id: "a:0", name: "Hidden Name" };
		expect(await owner.setHidden([entry], true)).toBe(true);
		expect(owner.entries).toEqual([entry]);
		owner.destroy();

		const reopened = await launch({ system });
		await reopened.preferences.hydratePreferences();
		({ LocalHiddenInbox } =
			await import("#lib/chat/local-hidden-inbox.svelte.ts"));
		const sameOwner = new LocalHiddenInbox(42);
		const otherAccount = new LocalHiddenInbox(43);
		expect(sameOwner.entries).toEqual([entry]);
		expect(otherAccount.entries).toEqual([]);
		await otherAccount.setHidden([entry], false);
		expect(sameOwner.entries).toEqual([entry]);
		await reopened.preferences.clearAccountPreferences();
		expect(sameOwner.entries).toEqual([]);
		expect(stored()?.hiddenInbox).toBeNull();
		sameOwner.destroy();
		otherAccount.destroy();
	});

	it("does not change the list when storage fails or a queued request outlives its account", async () => {
		const { preferences } = await launch({
			system: systemWith({ locale: "en-US" }),
		});
		await preferences.hydratePreferences();
		const { LocalHiddenInbox } =
			await import("#lib/chat/local-hidden-inbox.svelte.ts");
		const { clearAccountCaches } =
			await import("#lib/api/account-caches.ts");
		const hidden = new LocalHiddenInbox(42);
		const entry = { id: "a:1", name: "Someone" };
		storage.writable = false;
		expect(await hidden.setHidden([entry], true)).toBe(false);
		expect(hidden.entries).toEqual([]);
		storage.writable = true;

		const pending = hidden.setHidden([entry], true);
		clearAccountCaches();
		expect(await pending).toBe(false);
		expect(stored()?.hiddenInbox).toBeNull();
		hidden.destroy();
	});
});

it("gates profile views and outgoing read receipts without changing their saved opt-ins", async () => {
	const { preferences } = await launch({ system: usSystemAfter(0) });
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 11, 17, 23));
	await preferences.setPreferences({
		revealMessageRead: true,
		revealProfileViews: true,
		quietHours: { startMinute: 22 * 60, endMinute: 7 * 60 },
	});
	expect(preferences.readReceiptSharingAllowed()).toBe(false);
	expect(preferences.profileViewSharingAllowed()).toBe(false);
	vi.setSystemTime(new Date(2026, 11, 18, 7));
	expect(preferences.readReceiptSharingAllowed()).toBe(true);
	expect(preferences.profileViewSharingAllowed()).toBe(true);
	expect(stored()).toMatchObject({
		revealMessageRead: true,
		revealProfileViews: true,
	});
	await preferences.clearAccountPreferences();
	expect(stored()?.quietHours).toBeNull();
});
