import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));

import { resetPlatform, runningOn } from "#lib/test/platform.ts";
import {
	checkForUpdate,
	getUpdateCapability,
	installUpdate,
	startUpdateDownload,
	upstreamAppUpdaterEnabled,
} from "#lib/updates/index.ts";

const managed = {
	state: "unsupported",
	detail: { reason: "externallyManaged", detail: { installer: "nightgilt" } },
};

beforeEach(() => {
	invokeMock.mockReset();
	runningOn("android");
});

afterEach(() => {
	resetPlatform();
	vi.unstubAllEnvs();
});

describe("Nightgilt default: no upstream app self-updates", () => {
	beforeEach(() => {
		vi.stubEnv("NIGHTGILT_UPSTREAM_UPDATER", "");
	});

	it("is off unless the build opts in", () => {
		expect(upstreamAppUpdaterEnabled()).toBe(false);
	});

	it.each(["android", "linux", "macos", "windows"] as const)(
		"reports %s app updates as managed by Nightgilt without asking the backend",
		async (platform) => {
			runningOn(platform);
			expect(await getUpdateCapability()).toEqual(managed);
			expect(invokeMock).not.toHaveBeenCalled();
		},
	);

	it("never checks upstream for an app update", async () => {
		expect(await checkForUpdate({ trigger: "automatic" })).toEqual({
			available: false,
			currentVersion: null,
			release: null,
		});
		expect(invokeMock).not.toHaveBeenCalled();
	});

	it("refuses to download or install an upstream app build", async () => {
		await expect(
			startUpdateDownload("app", { trigger: "manual" }),
		).rejects.toThrow(/Nightgilt/);
		await expect(installUpdate("app")).rejects.toThrow(/Nightgilt/);
		expect(invokeMock).not.toHaveBeenCalled();
	});

	it("leaves add-on components on their existing path", async () => {
		invokeMock.mockResolvedValue({
			available: false,
			currentVersion: null,
			release: null,
		});
		await checkForUpdate({ trigger: "manual", component: "google-oauth" });
		expect(invokeMock).toHaveBeenCalledWith("updater_check", {
			component: "google-oauth",
			trigger: "manual",
		});
	});
});

describe("opt-in build", () => {
	it("asks the backend when NIGHTGILT_UPSTREAM_UPDATER=1", async () => {
		vi.stubEnv("NIGHTGILT_UPSTREAM_UPDATER", "1");
		invokeMock.mockResolvedValue({
			state: "supported",
			detail: { payloadSuffix: "-android.apk", canInstallNow: true },
		});
		expect(upstreamAppUpdaterEnabled()).toBe(true);
		await getUpdateCapability();
		expect(invokeMock).toHaveBeenCalledWith("updater_capability");
	});
});
