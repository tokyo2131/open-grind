// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({
	invoke: vi.fn<(command: string) => Promise<number>>(),
	isTauri: vi.fn(() => true),
	platform: vi.fn(() => "ios"),
	remeasure: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
	invoke: native.invoke,
	isTauri: native.isTauri,
}));
vi.mock("#lib/platform/os.ts", () => ({ currentPlatform: native.platform }));
vi.mock("#lib/util/screen-chrome.svelte.ts", () => ({
	remeasureScreenChrome: native.remeasure,
}));

import { installSystemTextSize } from "./system-text-size";

const root = document.documentElement;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const adjust = () => root.style.getPropertyValue("-webkit-text-size-adjust");

let stop: (() => void) | undefined;

async function install(): Promise<void> {
	stop = installSystemTextSize();
	await flush();
}

beforeEach(() => {
	native.invoke.mockReset();
	native.remeasure.mockReset();
	native.isTauri.mockReturnValue(true);
	native.platform.mockReturnValue("ios");
});

afterEach(() => {
	stop?.();
	stop = undefined;
	vi.restoreAllMocks();
});

describe("iOS Dynamic Type", () => {
	it("applies the system text scale to the page and remeasures the chrome", async () => {
		native.invoke.mockResolvedValue(1.35);
		await install();

		expect(native.invoke).toHaveBeenCalledExactlyOnceWith(
			"native_system_text_scale",
		);
		expect(adjust()).toBe("135%");
		// jsdom drops the unprefixed text-size-adjust, so only the -webkit- copy is readable here.
		expect(root.style.getPropertyValue("--text-scale")).toBe("1.35");
		expect(root.dataset.systemTextScale).toBe("1.35");
		expect(native.remeasure).toHaveBeenCalledOnce();
	});

	it("follows a text size changed in Settings when the app comes back", async () => {
		native.invoke.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
		await install();
		expect(adjust()).toBe("100%");

		vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
		document.dispatchEvent(new Event("visibilitychange"));
		await flush();

		expect(adjust()).toBe("200%");
		expect(root.dataset.systemTextScale).toBe("2");
		expect(native.remeasure).toHaveBeenCalledTimes(2);
	});

	it("does not remeasure when the size has not changed", async () => {
		native.invoke.mockResolvedValue(1.2);
		await install();
		window.dispatchEvent(new Event("focus"));
		await flush();

		expect(native.invoke).toHaveBeenCalledTimes(2);
		expect(native.remeasure).toHaveBeenCalledOnce();
	});

	it("ignores a stale answer that lands after a newer one", async () => {
		const slow = Promise.withResolvers<number>();
		native.invoke
			.mockReturnValueOnce(slow.promise)
			.mockResolvedValueOnce(1.5);
		stop = installSystemTextSize();
		window.dispatchEvent(new Event("focus"));
		await flush();
		slow.resolve(0.8);
		await flush();

		expect(adjust()).toBe("150%");
	});

	it.each([Number.NaN, 0.2, 9])(
		"refuses an implausible scale of %s",
		async (scale) => {
			native.invoke.mockResolvedValue(scale);
			await install();

			expect(adjust()).toBe("");
			expect(root.dataset.systemTextScale).toBeUndefined();
			expect(native.remeasure).not.toHaveBeenCalled();
		},
	);

	it("keeps the webview's sizing when an older native build lacks the command", async () => {
		native.invoke.mockRejectedValue(new Error("unknown command"));
		await install();

		expect(adjust()).toBe("");
	});

	it("puts the page back when it stops", async () => {
		native.invoke.mockResolvedValue(1.5);
		await install();
		stop?.();
		stop = undefined;

		expect(adjust()).toBe("");
		expect(root.style.getPropertyValue("--text-scale")).toBe("");
		expect(root.dataset.systemTextScale).toBeUndefined();
		window.dispatchEvent(new Event("focus"));
		await flush();
		expect(native.invoke).toHaveBeenCalledOnce();
	});

	it.each(["android", "macos"])(
		"leaves %s to its own webview text sizing",
		async (platform) => {
			native.platform.mockReturnValue(platform);
			await install();

			expect(native.invoke).not.toHaveBeenCalled();
		},
	);

	it("does nothing in a plain browser", async () => {
		native.isTauri.mockReturnValue(false);
		await install();

		expect(native.invoke).not.toHaveBeenCalled();
	});
});

describe("text scale tier", () => {
	it.each([
		[1, "default"],
		[1.35, "large"],
		[2, "accessibility"],
	])(
		"marks a %s scale as the %s tier and clears it on stop",
		async (scale, tier) => {
			native.invoke.mockResolvedValue(scale);
			await install();
			expect(root.dataset.textScaleTier).toBe(tier);
			stop?.();
			stop = undefined;
			expect(root.dataset.textScaleTier).toBeUndefined();
		},
	);
});
