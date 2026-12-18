import { beforeEach, describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({
	calls: [] as string[],
	fail: undefined as Error | undefined,
}));
vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({
	writeText: (text: string) => {
		if (plugin.fail) return Promise.reject(plugin.fail);
		plugin.calls.push(text);
		return Promise.resolve();
	},
}));

import { copyText } from "./clipboard";

describe("copyText", () => {
	beforeEach(() => {
		plugin.calls = [];
		plugin.fail = undefined;
	});

	it("writes through the clipboard plugin", async () => {
		await copyText("42");
		expect(plugin.calls).toEqual(["42"]);
	});

	it("lets the caller see a failure", async () => {
		plugin.fail = new RangeError("denied");
		await expect(copyText("x")).rejects.toThrow(RangeError);
		expect(plugin.calls).toEqual([]);
	});
});
