import { beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";

const { fetchRestMock } = vi.hoisted(() => ({ fetchRestMock: vi.fn() }));

vi.mock("#lib/api/transport.ts", async (importOriginal) => ({
	...(await importOriginal<typeof import("#lib/api/transport.ts")>()),
	fetchRest: fetchRestMock,
}));

import { getViews, recordProfileView } from "#lib/api/interest/views.ts";

const PHOTO = "cd".repeat(20);

function respondWith(body: unknown) {
	fetchRestMock.mockResolvedValue({
		jsonParsed: (schema: z.ZodType) => schema.parse(body),
		assertOk: vi.fn(),
	});
}

function preview(overrides: Record<string, unknown> = {}) {
	return {
		profileImageMediaHash: PHOTO,
		distance: 250,
		isFavorite: false,
		lastViewed: 1_710_000_000_000,
		isSecretAdmirer: false,
		viewedCount: { totalCount: 3, maxDisplayCount: 99 },
		rightNowStatus: "NONE",
		...overrides,
	};
}

beforeEach(() => {
	fetchRestMock.mockReset();
});

describe("getViews", () => {
	it("loads viewers and previews from the views list", async () => {
		respondWith({
			profiles: [
				preview({
					profileId: 7,
					displayName: "Blair",
					onlineUntil: null,
					isSecretAdmirer: true,
				}),
			],
			previews: [
				preview({ profileImageMediaHash: null, distance: null }),
			],
		});

		const result = await getViews();

		expect(fetchRestMock).toHaveBeenCalledExactlyOnceWith("/v7/views/list");
		expect(result.profiles).toEqual([
			expect.objectContaining({
				profileId: 7,
				displayName: "Blair",
				isSecretAdmirer: true,
				viewedCount: { totalCount: 3, maxDisplayCount: 99 },
				rightNowStatus: "NONE",
			}),
		]);
		expect(result.previews).toEqual([
			expect.objectContaining({
				profileImageMediaHash: null,
				distance: null,
				isSecretAdmirer: false,
			}),
		]);
		expect(result.previews[0]).not.toHaveProperty("profileId");
	});

	it("treats an unknown right-now status as none", async () => {
		respondWith({
			profiles: [],
			previews: [preview({ rightNowStatus: "HOSTING_LATER" })],
		});

		const result = await getViews();

		expect(result.previews[0]?.rightNowStatus).toBe("NONE");
	});

	it("refuses the list when a viewer omits the view count", async () => {
		const { viewedCount, ...profile } = preview({
			profileId: 7,
			displayName: "Blair",
		});
		expect(viewedCount.totalCount).toBe(3);
		respondWith({ profiles: [profile], previews: [] });

		await expect(getViews()).rejects.toThrow();
	});
});

describe("recordProfileView", () => {
	it("posts an unknown source for the profile and checks the status", async () => {
		const assertOk = vi.fn();
		fetchRestMock.mockResolvedValue({ assertOk });

		await recordProfileView({ profileId: 7 });

		expect(fetchRestMock).toHaveBeenCalledExactlyOnceWith("/v5/views/7", {
			method: "POST",
			body: { source: "UNKNOWN", foundVia: null },
		});
		expect(assertOk).toHaveBeenCalledOnce();
	});

	it("rejects when the server refuses the visit", async () => {
		fetchRestMock.mockResolvedValue({
			assertOk: () => {
				throw new Error("API request failed with status 403");
			},
		});

		await expect(recordProfileView({ profileId: 7 })).rejects.toThrow(
			/403/,
		);
	});
});
