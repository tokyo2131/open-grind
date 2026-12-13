import { beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";

const { fetchRestMock } = vi.hoisted(() => ({ fetchRestMock: vi.fn() }));

vi.mock("#lib/api/transport.ts", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/api/transport.ts")>()),
	fetchRest: fetchRestMock,
}));

import { getReceivedTaps, sendTap } from "#lib/api/interest/taps.ts";

const PHOTO = "ab".repeat(20);

function respondWith(body: unknown) {
	fetchRestMock.mockResolvedValue({
		jsonParsed: (schema: z.ZodType) => schema.parse(body),
	});
}

function receivedTap(overrides: Record<string, unknown> = {}) {
	return {
		profileId: 42,
		displayName: "Alex",
		timestamp: 1_710_000_000_000,
		tapType: 1,
		lastOnline: 1_710_000_000_000,
		isBoosting: false,
		isMutual: true,
		rightNowType: "COFFEE",
		rightNowStatus: "ACTIVE",
		isViewable: true,
		profileImageMediaHash: PHOTO,
		distance: 100,
		isFavorite: false,
		...overrides,
	};
}

beforeEach(() => {
	fetchRestMock.mockReset();
});

describe("received taps", () => {
	it("loads the received list and turns a tap of none into null", async () => {
		respondWith({
			profiles: [receivedTap({ tapType: 3, isMutual: false })],
		});

		const result = await getReceivedTaps();

		expect(fetchRestMock).toHaveBeenCalledExactlyOnceWith(
			"/v2/taps/received",
		);
		expect(result.profiles).toEqual([
			expect.objectContaining({
				profileId: 42,
				displayName: "Alex",
				tapType: null,
				isMutual: false,
				isViewable: true,
				rightNowStatus: "ACTIVE",
				profileImageMediaHash: PHOTO,
			}),
		]);
	});

	it("keeps the list when a tap type is not one the client models", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		respondWith({ profiles: [receivedTap({ tapType: 99 })] });

		const result = await getReceivedTaps();

		expect(result.profiles[0]?.tapType).toBeNull();
	});

	it("refuses the list when a profile omits whether it can be opened", async () => {
		const { isViewable, ...profile } = receivedTap();
		expect(isViewable).toBe(true);
		respondWith({ profiles: [profile] });

		await expect(getReceivedTaps()).rejects.toThrow();
	});
});

describe("sendTap", () => {
	it("posts the recipient and tap type and returns whether it is mutual", async () => {
		respondWith({ isMutual: true });

		const result = await sendTap({ recipientId: 42, tapType: 1 });

		expect(fetchRestMock).toHaveBeenCalledExactlyOnceWith("/v2/taps/add", {
			method: "POST",
			body: { recipientId: 42, tapType: 1 },
		});
		expect(result).toEqual({ isMutual: true });
	});

	it("rejects a response that does not say whether the tap is mutual", async () => {
		respondWith({});

		await expect(
			sendTap({ recipientId: 42, tapType: 0 }),
		).rejects.toThrow();
	});
});
