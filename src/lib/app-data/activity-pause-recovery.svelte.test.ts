import { decode } from "@msgpack/msgpack";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { files, invokeMock, listenMock, storage, toastError } = vi.hoisted(
	() => ({
		files: new Map<string, Uint8Array>(),
		invokeMock: vi.fn(),
		listenMock: vi.fn(),
		storage: {
			writable: true,
			writeGates: [] as Promise<void>[],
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
	writeAppDataFileAtomic: async ({
		path,
		content,
	}: {
		path: string;
		content: Uint8Array;
	}) => {
		storage.writes++;
		await storage.writeGates.shift();
		if (!storage.writable) throw new Error("read-only");
		files.set(path, content);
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

function stored(): Record<string, unknown> | undefined {
	const content = files.get(PREFERENCES);
	return content === undefined
		? undefined
		: (decode(content) as Record<string, unknown>);
}

beforeEach(() => {
	files.clear();
	sessionStorage.clear();
	storage.writable = true;
	storage.writeGates.length = 0;
	storage.writes = 0;
	invokeMock.mockReset();
	listenMock.mockReset().mockResolvedValue(() => {});
	toastError.mockReset();
	vi.useRealTimers();
});

describe("recovering an interrupted activity pause", () => {
	const key = "nightgilt.pending-activity-pause";
	const system = systemWith({ locale: "en-US", measurementSystem: "us" });

	async function interruptedPause() {
		const { preferences } = await launch({ system });
		await preferences.setPreferences({ revealProfileViews: true });
		sessionStorage.setItem(key, "previous-document");
	}

	it("recovers the pause to disk and lets the user explicitly unpause", async () => {
		await interruptedPause();
		const { preferences } = await launch({ system });
		expect((await preferences.getPreferences()).incognitoMode).toBe(true);
		expect(preferences.profileViewSharingAllowed()).toBe(false);
		expect(stored()?.incognitoMode).toBe(true);
		expect(sessionStorage.getItem(key)).toBeNull();

		await preferences.setPreferences({ incognitoMode: false });
		expect(stored()?.incognitoMode).toBe(false);
		expect(preferences.profileViewSharingAllowed()).toBe(true);
	});

	it("keeps views blocked while a concurrent explicit unpause is awaiting its native write", async () => {
		await interruptedPause();
		const recoverGate = Promise.withResolvers<void>();
		const unpauseGate = Promise.withResolvers<void>();
		storage.writeGates.push(recoverGate.promise, unpauseGate.promise);
		const before = storage.writes;

		const { preferences } = await launch({ system });
		const recovery = preferences.getPreferences();
		await vi.waitFor(() => expect(storage.writes).toBe(before + 1));
		const unpause = preferences.setPreferences({ incognitoMode: false });
		expect(preferences.profileViewSharingAllowed()).toBe(false);

		recoverGate.resolve();
		expect((await recovery).incognitoMode).toBe(true);
		await vi.waitFor(() => expect(storage.writes).toBe(before + 2));
		expect(stored()?.incognitoMode).toBe(true);
		expect(preferences.profileViewSharingAllowed()).toBe(false);

		unpauseGate.resolve();
		await unpause;
		expect(stored()?.incognitoMode).toBe(false);
		expect(preferences.profileViewSharingAllowed()).toBe(true);
	});

	it("keeps the pause visible and effective if the recovery write fails", async () => {
		await interruptedPause();
		storage.writable = false;
		const { preferences } = await launch({ system });
		expect((await preferences.getPreferences()).incognitoMode).toBe(true);
		expect(preferences.profileViewSharingAllowed()).toBe(false);
		expect(stored()?.incognitoMode).toBe(false);
		expect(sessionStorage.getItem(key)).toBe("previous-document");
		expect(toastError).toHaveBeenCalled();
		await expect(
			preferences.setPreferences({ incognitoMode: false }),
		).rejects.toThrow("read-only");
		expect(preferences.profileViewSharingAllowed()).toBe(false);
		const reopened = await launch({ system });
		expect(
			(await reopened.preferences.getPreferences()).incognitoMode,
		).toBe(true);
		expect(reopened.preferences.profileViewSharingAllowed()).toBe(false);

		storage.writable = true;
		await reopened.preferences.clearAccountPreferences();
		expect(stored()?.revealProfileViews).toBe(false);
		expect(sessionStorage.getItem(key)).toBeNull();
		expect(preferences.profileViewSharingAllowed()).toBe(false);
	});

	it("does not leave an interrupted marker after an explicit save failure", async () => {
		const { preferences } = await launch({ system });
		await preferences.setPreferences({ revealProfileViews: true });
		storage.writable = false;
		await expect(
			preferences.setPreferences({ incognitoMode: true }),
		).rejects.toThrow("read-only");
		expect(sessionStorage.getItem(key)).toBeNull();
		expect(stored()?.incognitoMode).toBe(false);
	});
});
