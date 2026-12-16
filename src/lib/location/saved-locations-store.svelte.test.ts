import { decode } from "@msgpack/msgpack";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
