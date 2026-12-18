// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import { runningOn } from "#lib/test/platform.ts";

const { checkPermissionsMock, getCurrentPositionMock, requestPermissionsMock } =
	vi.hoisted(() => ({
		checkPermissionsMock: vi.fn(),
		getCurrentPositionMock: vi.fn(),
		requestPermissionsMock: vi.fn(),
	}));

vi.mock("@tauri-apps/plugin-geolocation", () => ({
	checkPermissions: checkPermissionsMock,
	getCurrentPosition: getCurrentPositionMock,
	requestPermissions: requestPermissionsMock,
}));

const { FIX_TIMED_OUT, locationRequest } =
	await import("./location-request.svelte");

const BERLIN = {
	timestamp: 0,
	coords: { latitude: 52.52, longitude: 13.405, accuracy: 12 },
};

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => {
		resolve = r;
	});
	return { promise, resolve };
}

describe("locationRequest", () => {
	beforeEach(() => {
		runningOn("android");
		checkPermissionsMock.mockResolvedValue({ location: "granted" });
		getCurrentPositionMock.mockResolvedValue(BERLIN);
		requestPermissionsMock.mockResolvedValue({ location: "granted" });
	});

	afterEach(() => {
		locationRequest.abort();
		vi.resetAllMocks();
	});

	it("rejects a fix whose coordinates or accuracy cannot be a place", async () => {
		getCurrentPositionMock.mockResolvedValue({
			timestamp: 0,
			coords: { latitude: 95, longitude: 13, accuracy: 8 },
		});
		await expect(locationRequest.run()).resolves.toEqual({
			status: "error",
			error: "invalid-fix",
			reason: "failed",
		});
		expect(locationRequest.lastFix).toBeNull();

		getCurrentPositionMock.mockResolvedValue({
			timestamp: 0,
			coords: { latitude: 52, longitude: 13, accuracy: -1 },
		});
		await expect(locationRequest.run()).resolves.toMatchObject({
			status: "error",
			reason: "failed",
		});
		expect(locationRequest.lastFix).toBeNull();
	});

	it("wraps a world-copy longitude onto the same meridian", async () => {
		getCurrentPositionMock.mockResolvedValue({
			timestamp: 0,
			coords: { latitude: 52, longitude: 373, accuracy: 8 },
		});
		await expect(locationRequest.run()).resolves.toEqual({
			status: "ok",
			coords: { lat: 52, lon: 13, accuracyMeters: 8 },
		});
	});

	it("returns coordinates when the permission is already granted", async () => {
		await expect(locationRequest.run()).resolves.toEqual({
			status: "ok",
			coords: { lat: 52.52, lon: 13.405, accuracyMeters: 12 },
		});
		expect(requestPermissionsMock).not.toHaveBeenCalled();
	});

	it("does not expose a previous account’s cached coordinates after account reset", async () => {
		await expect(locationRequest.run()).resolves.toMatchObject({
			status: "ok",
		});
		expect(locationRequest.lastFix).not.toBeNull();
		expect(locationRequest.lastFixAt).not.toBeNull();

		clearAccountCaches();

		expect(locationRequest.lastFix).toBeNull();
		expect(locationRequest.lastFixAt).toBeNull();
	});

	it("prompts once when the permission has never been asked", async () => {
		checkPermissionsMock.mockResolvedValue({ location: "prompt" });
		await expect(locationRequest.run()).resolves.toMatchObject({
			status: "ok",
		});
		expect(requestPermissionsMock).toHaveBeenCalledExactlyOnceWith([
			"location",
		]);
	});

	it("reports denial when the prompt is rejected", async () => {
		checkPermissionsMock.mockResolvedValue({
			location: "prompt-with-rationale",
		});
		requestPermissionsMock.mockResolvedValue({ location: "denied" });
		await expect(locationRequest.run()).resolves.toEqual({
			status: "denied",
			missing: "permission",
		});
	});

	it("reports denial without prompting when already denied for good", async () => {
		checkPermissionsMock.mockResolvedValue({ location: "denied" });
		await expect(locationRequest.run()).resolves.toEqual({
			status: "denied",
			missing: "permission",
		});
		expect(requestPermissionsMock).not.toHaveBeenCalled();
		expect(getCurrentPositionMock).not.toHaveBeenCalled();
	});

	it.each(["android", "ios"] as const)(
		"on %s reports Precise Location as missing when only Approximate is granted",
		async (platform) => {
			runningOn(platform);
			checkPermissionsMock.mockResolvedValue({
				location: "denied",
				coarseLocation: "granted",
			});
			await expect(locationRequest.run()).resolves.toEqual({
				status: "denied",
				missing: "precision",
			});
			expect(getCurrentPositionMock).not.toHaveBeenCalled();
		},
	);

	it.each(["android", "ios"] as const)(
		"on %s reports Precise Location as missing right after the prompt grants Approximate",
		async (platform) => {
			runningOn(platform);
			checkPermissionsMock.mockResolvedValue({
				location: "prompt",
				coarseLocation: "prompt",
			});
			requestPermissionsMock.mockResolvedValue({
				location: "denied",
				coarseLocation: "granted",
			});
			await expect(locationRequest.run()).resolves.toEqual({
				status: "denied",
				missing: "precision",
			});
		},
	);

	it.each(["android", "ios"] as const)(
		"on %s reports the permission as missing when location is refused outright",
		async (platform) => {
			runningOn(platform);
			checkPermissionsMock.mockResolvedValue({
				location: "denied",
				coarseLocation: "denied",
			});
			await expect(locationRequest.run()).resolves.toEqual({
				status: "denied",
				missing: "permission",
			});
		},
	);

	it("never prompts when asked not to", async () => {
		checkPermissionsMock.mockResolvedValue({ location: "prompt" });
		await expect(locationRequest.run({ prompt: false })).resolves.toEqual({
			status: "denied",
			missing: "permission",
		});
		expect(requestPermissionsMock).not.toHaveBeenCalled();
	});

	it("is unsupported off mobile", async () => {
		runningOn("macos");
		await expect(locationRequest.run()).resolves.toEqual({
			status: "unsupported",
		});
		expect(checkPermissionsMock).not.toHaveBeenCalled();
	});

	it("surfaces the plugin's string rejection as an error outcome", async () => {
		getCurrentPositionMock.mockRejectedValue("Location unavailable.");
		await expect(locationRequest.run()).resolves.toEqual({
			status: "error",
			error: "Location unavailable.",
			reason: "failed",
		});
	});

	it("reads a denied rejection from the plugin as a denial", async () => {
		runningOn("ios");
		getCurrentPositionMock.mockRejectedValue(
			"[denied] - The operation couldn’t be completed.",
		);
		await expect(locationRequest.run()).resolves.toEqual({
			status: "denied",
			missing: "permission",
		});
	});

	it("tells Location Services being off apart from other failures", async () => {
		runningOn("ios");
		checkPermissionsMock.mockRejectedValue(
			"[disabled] - Location services are not enabled.",
		);
		await expect(locationRequest.run()).resolves.toEqual({
			status: "error",
			error: "[disabled] - Location services are not enabled.",
			reason: "disabled",
		});
		expect(getCurrentPositionMock).not.toHaveBeenCalled();
	});

	it("treats a fix that never came like any other failure", async () => {
		runningOn("ios");
		getCurrentPositionMock.mockRejectedValue(
			"[timeout] - Timed out waiting for a location fix.",
		);
		await expect(locationRequest.run()).resolves.toEqual({
			status: "error",
			error: "[timeout] - Timed out waiting for a location fix.",
			reason: "failed",
		});
	});

	it("abort() discards a fix that is already in flight", async () => {
		const fix = deferred<typeof BERLIN>();
		getCurrentPositionMock.mockReturnValue(fix.promise);
		const outcome = locationRequest.run();
		await vi.waitFor(() => expect(locationRequest.pending).toBe(true));

		locationRequest.abort();
		expect(locationRequest.pending).toBe(false);
		fix.resolve(BERLIN);

		await expect(outcome).resolves.toEqual({ status: "aborted" });
	});

	it("abort() also discards an in-flight permission prompt", async () => {
		const prompt = deferred<{ location: string }>();
		checkPermissionsMock.mockResolvedValue({ location: "prompt" });
		requestPermissionsMock.mockReturnValue(prompt.promise);
		const outcome = locationRequest.run();
		await vi.waitFor(() =>
			expect(requestPermissionsMock).toHaveBeenCalled(),
		);

		locationRequest.abort();
		prompt.resolve({ location: "granted" });

		await expect(outcome).resolves.toEqual({ status: "aborted" });
		expect(getCurrentPositionMock).not.toHaveBeenCalled();
	});

	it("keeps only the newest of two overlapping runs", async () => {
		const first = deferred<typeof BERLIN>();
		getCurrentPositionMock.mockReturnValueOnce(first.promise);
		const stale = locationRequest.run();
		await vi.waitFor(() => expect(locationRequest.pending).toBe(true));

		const fresh = locationRequest.run();
		first.resolve(BERLIN);

		await expect(stale).resolves.toEqual({ status: "aborted" });
		await expect(fresh).resolves.toMatchObject({ status: "ok" });
	});

	it("an aborted run does not clear the pending flag of its successor", async () => {
		const first = deferred<typeof BERLIN>();
		const second = deferred<typeof BERLIN>();
		getCurrentPositionMock.mockReturnValueOnce(first.promise);
		getCurrentPositionMock.mockReturnValueOnce(second.promise);
		const stale = locationRequest.run();
		await vi.waitFor(() => expect(locationRequest.pending).toBe(true));
		const fresh = locationRequest.run();

		first.resolve(BERLIN);
		await stale;
		expect(locationRequest.pending).toBe(true);

		second.resolve(BERLIN);
		await fresh;
		expect(locationRequest.pending).toBe(false);
	});
});

describe("abortStale", () => {
	beforeEach(() => {
		runningOn("android");
		checkPermissionsMock.mockResolvedValue({ location: "granted" });
		getCurrentPositionMock.mockResolvedValue(BERLIN);
	});

	afterEach(() => {
		locationRequest.abort();
		vi.resetAllMocks();
	});

	it("cancels the run it was scoped to", async () => {
		const fix = deferred<typeof BERLIN>();
		getCurrentPositionMock.mockReturnValue(fix.promise);
		const outcome = locationRequest.run();
		const generation = locationRequest.generation;
		await vi.waitFor(() => expect(locationRequest.pending).toBe(true));

		locationRequest.abortStale(generation);
		expect(locationRequest.pending).toBe(false);
		fix.resolve(BERLIN);
		await expect(outcome).resolves.toEqual({ status: "aborted" });
	});

	it("spares a newer run", async () => {
		const first = deferred<typeof BERLIN>();
		const second = deferred<typeof BERLIN>();
		getCurrentPositionMock.mockReturnValueOnce(first.promise);
		getCurrentPositionMock.mockReturnValueOnce(second.promise);
		const stale = locationRequest.run();
		const staleGeneration = locationRequest.generation;
		await vi.waitFor(() => expect(locationRequest.pending).toBe(true));
		const fresh = locationRequest.run();

		locationRequest.abortStale(staleGeneration);
		expect(locationRequest.pending).toBe(true);

		first.resolve(BERLIN);
		second.resolve(BERLIN);
		await expect(stale).resolves.toEqual({ status: "aborted" });
		await expect(fresh).resolves.toMatchObject({ status: "ok" });
	});

	it("gives up on a fix that never arrives instead of staying pending", async () => {
		vi.useFakeTimers();
		try {
			getCurrentPositionMock.mockReturnValue(new Promise(() => {}));
			const outcome = locationRequest.run({ fixTimeoutMs: 1000 });
			await vi.advanceTimersByTimeAsync(999);
			expect(locationRequest.pending).toBe(true);
			await vi.advanceTimersByTimeAsync(1);
			await expect(outcome).resolves.toEqual({
				status: "error",
				error: FIX_TIMED_OUT,
				reason: "failed",
			});
			expect(locationRequest.pending).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});

	it("recovers from a hung permission check without asking for permission later", async () => {
		vi.useFakeTimers();
		const stalePermission = deferred<{ location: string }>();
		try {
			checkPermissionsMock.mockReturnValueOnce(stalePermission.promise);
			const outcome = locationRequest.run();
			await vi.advanceTimersByTimeAsync(3_000);

			expect(locationRequest.pending).toBe(false);
			await expect(outcome).resolves.toMatchObject({
				status: "error",
				reason: "failed",
			});
			stalePermission.resolve({ location: "prompt" });
			await vi.advanceTimersByTimeAsync(0);
			expect(requestPermissionsMock).not.toHaveBeenCalled();
			expect(getCurrentPositionMock).not.toHaveBeenCalled();

			await expect(locationRequest.run()).resolves.toMatchObject({
				status: "ok",
			});
		} finally {
			locationRequest.abort();
			stalePermission.resolve({ location: "denied" });
			vi.useRealTimers();
		}
	});

	it("never times out the permission prompt itself", async () => {
		vi.useFakeTimers();
		try {
			checkPermissionsMock.mockResolvedValue({ location: "prompt" });
			const answer = deferred<{ location: string }>();
			requestPermissionsMock.mockReturnValue(answer.promise);
			const outcome = locationRequest.run({ fixTimeoutMs: 1000 });
			await vi.advanceTimersByTimeAsync(60_000);
			expect(locationRequest.pending).toBe(true);
			answer.resolve({ location: "granted" });
			await expect(outcome).resolves.toMatchObject({ status: "ok" });
		} finally {
			vi.useRealTimers();
		}
	});
});
