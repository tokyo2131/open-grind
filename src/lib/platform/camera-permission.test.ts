import { expect, it, vi } from "vitest";

import { watchCameraPermission } from "./camera-permission.ts";

it("does not attach a listener after the camera control has unmounted", async () => {
	const status = Object.assign(new EventTarget(), { state: "granted" });
	const addListener = vi.spyOn(status, "addEventListener");
	const pending = Promise.withResolvers<typeof status>();
	const query = vi.fn(() => pending.promise);
	const permission = vi
		.spyOn(globalThis, "navigator", "get")
		.mockReturnValue({ permissions: { query } } as unknown as Navigator);
	try {
		const onChange = vi.fn();
		const stop = watchCameraPermission(onChange);
		expect(query).toHaveBeenCalledWith({ name: "camera" });
		stop();
		pending.resolve(status);
		await pending.promise;
		expect(addListener).not.toHaveBeenCalled();
		expect(onChange).not.toHaveBeenCalled();
	} finally {
		permission.mockRestore();
	}
});

it("reports permission changes while mounted and detaches when closed", async () => {
	const status = Object.assign(new EventTarget(), { state: "prompt" });
	const removeListener = vi.spyOn(status, "removeEventListener");
	const permission = vi
		.spyOn(globalThis, "navigator", "get")
		.mockReturnValue({
			permissions: { query: () => Promise.resolve(status) },
		} as unknown as Navigator);
	const onChange = vi.fn();
	const stop = watchCameraPermission(onChange);
	try {
		await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith("prompt"));
		status.state = "granted";
		status.dispatchEvent(new Event("change"));
		expect(onChange.mock.calls).toEqual([["prompt"], ["granted"]]);
		stop();
		status.state = "denied";
		status.dispatchEvent(new Event("change"));
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(removeListener).toHaveBeenCalledWith(
			"change",
			expect.any(Function),
		);
	} finally {
		stop();
		permission.mockRestore();
	}
});
