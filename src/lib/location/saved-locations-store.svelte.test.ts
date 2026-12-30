import { decode, encode } from "@msgpack/msgpack";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { coarsenGeohash, encodeGeohash } from "#lib/model/geohash.ts";

const { files, invokeMock, listenMock, storage, toastError } = vi.hoisted(
	() => ({
		files: new Map<string, Uint8Array>(),
		invokeMock: vi.fn(),
		listenMock: vi.fn(),
		storage: {
			writable: true,
			pause: null as Promise<void> | null,
			writes: 0,
		},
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
		storage.writes++;
		if (storage.pause !== null) {
			return storage.pause.then(() => {
				files.set(path, content);
			});
		}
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
	const store = await import("./saved-locations-store");
	return { started, preferences, store };
}

const systemWith = (settings: object) => () => Promise.resolve(settings);

function stored(): Record<string, unknown> | undefined {
	const content = files.get(PREFERENCES);
	return content === undefined
		? undefined
		: (decode(content) as Record<string, unknown>);
}

beforeEach(() => {
	files.clear();
	storage.writable = true;
	storage.pause = null;
	storage.writes = 0;
	invokeMock.mockReset();
	listenMock.mockReset().mockResolvedValue(() => {});
	toastError.mockReset();
});

const system = systemWith({ locale: "en-GB", measurementSystem: "uk" });
const MANCHESTER = { lat: 53.48095, lon: -2.23743 };
const LONDON = { lat: 51.50735, lon: -0.12776 };

describe("saved locations store", () => {
	it("persists saved places across a relaunch", async () => {
		const first = await launch({ system });
		await first.preferences.getPreferences();
		await first.store.saveLocation({
			name: "Home",
			coordinates: MANCHESTER,
		});
		await first.store.saveLocation({ name: "Work", coordinates: LONDON });
		expect(first.store.savedLocations().map((e) => e.name)).toEqual([
			"Home",
			"Work",
		]);

		const next = await launch({ system });
		await next.preferences.getPreferences();
		expect(next.store.savedLocations().map((e) => e.name)).toEqual([
			"Home",
			"Work",
		]);
		expect(stored()?.savedLocations).toHaveLength(2);
	});

	it("rewrites legacy precise saved places without changing their names or order", async () => {
		const exact = encodeGeohash(MANCHESTER);
		const coarse = coarsenGeohash(exact);
		const work = {
			id: "work",
			name: "Work",
			geohash: coarsenGeohash(encodeGeohash(LONDON)),
		};
		const migrated = [{ id: "home", name: "Home", geohash: coarse }, work];
		expect(coarse).not.toBe(exact);
		files.set(
			PREFERENCES,
			encode({
				geohash: null,
				stayOnline: false,
				savedLocations: [{ ...migrated[0], geohash: exact }, work],
			}),
		);

		const { preferences, store } = await launch({ system });
		await preferences.getPreferences();

		expect(store.savedLocations()).toEqual(migrated);
		expect(stored()).toMatchObject({
			geohash: null,
			stayOnline: false,
			savedLocations: migrated,
		});
	});

	it("removes precise saved coordinates even while native regional settings are pending", async () => {
		const exact = encodeGeohash(MANCHESTER);
		const place = { id: "saved", name: "Saved", geohash: exact };
		files.set(
			PREFERENCES,
			encode({ systemUnitsPending: true, savedLocations: [place] }),
		);
		const regional = Promise.withResolvers<unknown>();
		const { preferences } = await launch({
			system: () => regional.promise,
		});
		const loading = preferences.getPreferences();
		const expected = [{ ...place, geohash: coarsenGeohash(exact) }];
		try {
			await vi.waitFor(() =>
				expect(stored()?.savedLocations).toEqual(expected),
			);
			expect(stored()?.systemUnitsPending).toBe(true);
		} finally {
			regional.resolve(await system());
			await loading;
		}
		expect(stored()?.systemUnitsPending).toBe(false);
		expect(stored()?.savedLocations).toEqual(expected);
	});

	it("keeps both of two edits made back to back", async () => {
		const { preferences, store } = await launch({ system });
		await preferences.getPreferences();
		await Promise.all([
			store.saveLocation({ name: "Home", coordinates: MANCHESTER }),
			store.saveLocation({ name: "Work", coordinates: LONDON }),
		]);
		expect(store.savedLocations()).toHaveLength(2);
	});

	it("edits and removes saved places", async () => {
		const { preferences, store } = await launch({ system });
		await preferences.getPreferences();
		await store.saveLocation({ name: "Home", coordinates: MANCHESTER });
		await store.saveLocation({ name: "Work", coordinates: LONDON });
		const [home, work] = store.savedLocations();
		await store.renameSavedLocation({ id: home!.id, name: "Flat" });
		await store.moveSavedLocation({ id: home!.id, coordinates: LONDON });
		await store.reorderSavedLocation({ id: work!.id, offset: -1 });
		await store.removeSavedLocation(work!.id);
		expect(store.savedLocations()).toEqual([
			{ id: home!.id, name: "Flat", geohash: work!.geohash },
		]);
	});

	it("are dropped with the account on sign-out", async () => {
		const { preferences, store } = await launch({ system });
		await preferences.getPreferences();
		await store.saveLocation({ name: "Home", coordinates: MANCHESTER });
		await preferences.clearAccountPreferences();
		expect(store.savedLocations()).toEqual([]);
		expect(stored()?.savedLocations).toEqual([]);
	});
});

it("does not write a queued place from the previous account", async () => {
	const { preferences, store } = await launch({ system });
	const { clearAccountCaches } = await import("#lib/api/account-caches.ts");
	await preferences.getPreferences();
	const held = Promise.withResolvers<void>();
	storage.pause = held.promise;
	const before = storage.writes;
	const earlier = preferences.setPreferences({ hapticFeedback: false });
	await vi.waitFor(() => expect(storage.writes).toBe(before + 1));
	const pending = store.saveLocation({
		name: "Old account draft",
		coordinates: MANCHESTER,
	});

	clearAccountCaches();
	held.resolve();
	await Promise.all([earlier, pending]);
	expect(stored()?.savedLocations).toEqual([]);
	expect(store.savedLocations()).toEqual([]);
	expect(storage.writes).toBe(before + 1);
});

it("does not publish a finished place write to a different account", async () => {
	const { preferences, store } = await launch({ system });
	const { clearAccountCaches } = await import("#lib/api/account-caches.ts");
	await preferences.getPreferences();
	const held = Promise.withResolvers<void>();
	storage.pause = held.promise;
	const before = storage.writes;
	const pending = store.saveLocation({
		name: "Old account draft",
		coordinates: LONDON,
	});
	await vi.waitFor(() => expect(storage.writes).toBe(before + 1));

	clearAccountCaches();
	held.resolve();
	await pending;
	expect(store.savedLocations()).toEqual([]);
	await preferences.clearAccountPreferences();
	expect(stored()?.savedLocations).toEqual([]);
});

it("keeps a browse area after restart without replacing the saved location", async () => {
	const home = coarsenGeohash(encodeGeohash(MANCHESTER));
	const preciseBrowse = encodeGeohash({ lat: 48.8566123, lon: 2.3522456 });
	const browse = coarsenGeohash(preciseBrowse);
	const first = await launch({ system });
	await first.preferences.setPreferences({
		geohash: home,
		exploreGeohash: preciseBrowse,
	});
	expect(stored()?.geohash).toBe(home);
	expect(stored()?.exploreGeohash).toBe(browse);

	const next = await launch({ system });
	const restored = await next.preferences.getPreferences();
	expect(restored.geohash).toBe(home);
	expect(restored.exploreGeohash).toBe(browse);

	await next.preferences.clearAccountPreferences();
	expect((await next.preferences.getPreferences()).exploreGeohash).toBeNull();
	expect((await next.preferences.getPreferences()).geohash).toBeNull();
});
