import { afterEach, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const platform = vi.hoisted(() => ({ ios: true }));
vi.mock("#lib/platform/os.ts", () => ({ looksLikeIos: () => platform.ios }));

import {
	endNativeCall,
	reportNativeIncomingCall,
	startNativeOutgoingCall,
	takeNativeCallAction,
} from "./native-call";

afterEach(() => {
	invoke.mockReset();
	platform.ios = true;
});

it("reports an incoming iPhone call through CallKit", async () => {
	invoke.mockResolvedValue(true);
	await expect(
		reportNativeIncomingCall({
			id: "11111111-1111-1111-1111-111111111111",
			handle: "Alex",
			video: false,
		}),
	).resolves.toBe(true);
	expect(invoke).toHaveBeenCalledWith("callkit_report_incoming", {
		uuid: "11111111-1111-1111-1111-111111111111",
		handle: "Alex",
		video: false,
	});
});

it("starts an outgoing CallKit call and can read the native answer", async () => {
	invoke.mockResolvedValueOnce(true).mockResolvedValueOnce("answer");
	await expect(
		startNativeOutgoingCall({
			id: "22222222-2222-2222-2222-222222222222",
			handle: "Alex",
			video: true,
		}),
	).resolves.toBe(true);
	await expect(takeNativeCallAction()).resolves.toBe("answer");
});

it("does not call CallKit off iPhone", async () => {
	platform.ios = false;
	await expect(
		reportNativeIncomingCall({
			id: "33333333-3333-3333-3333-333333333333",
			handle: "Alex",
			video: false,
		}),
	).resolves.toBe(false);
	await endNativeCall();
	expect(invoke).not.toHaveBeenCalled();
});
