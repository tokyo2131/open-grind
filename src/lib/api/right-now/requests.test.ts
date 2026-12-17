import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchRestMock } = vi.hoisted(() => ({ fetchRestMock: vi.fn() }));

vi.mock("#lib/api/transport.ts", () => ({ fetchRest: fetchRestMock }));

import {
	getReceivedRightNowRequests,
	getSentRightNowRequests,
	sendRightNowRequest,
	updateRightNowRequest,
} from "#lib/api/right-now/requests.ts";
import { requestsOf, restResponse } from "#lib/test/rest-response.ts";

const received = {
	id: 3,
	profileId: 7,
	displayName: "Synthetic sender",
	status: "PENDING",
	postId: 18,
	createdAt: 1_800_000_000_000,
	updatedAt: 1_800_000_000_020,
};

beforeEach(() => fetchRestMock.mockReset());

describe("Right Now requests contract", () => {
	it("reads only the Right Now post queue and retains no media metadata", async () => {
		fetchRestMock.mockResolvedValueOnce(
			restResponse({
				body: {
					requests: [
						{
							...received,
							primaryMediaHash: "discard",
							distance: 20,
						},
					],
				},
			}),
		);
		await expect(getReceivedRightNowRequests()).resolves.toEqual([
			received,
		]);
		expect(requestsOf(fetchRestMock)).toEqual([
			{
				path: "/v1/rightnow/requests/inbox",
				method: "GET",
				body: undefined,
			},
		]);
	});

	it("reads a pending sent request without inferring an identity", async () => {
		const sent = {
			recipientProfileId: null,
			postId: 23,
			status: "PENDING",
			createdAt: received.createdAt,
			updatedAt: received.updatedAt,
		};
		fetchRestMock.mockResolvedValueOnce(
			restResponse({ body: { requests: [sent] } }),
		);
		await expect(getSentRightNowRequests()).resolves.toEqual([sent]);
		expect(requestsOf(fetchRestMock)[0]?.path).toBe(
			"/v1/rightnow/requests/outbox",
		);
	});

	it("sends to a post ID and responds using the distinct request ID", async () => {
		fetchRestMock
			.mockResolvedValueOnce(restResponse({ status: 201 }))
			.mockResolvedValueOnce(restResponse({ status: 204 }));
		await sendRightNowRequest(18);
		await updateRightNowRequest({ requestId: 3, status: "ACCEPTED" });
		expect(requestsOf(fetchRestMock)).toEqual([
			{
				path: "/v1/rightnow/requests",
				method: "POST",
				body: { postId: 18 },
			},
			{
				path: "/v1/rightnow/requests/3",
				method: "PUT",
				body: { status: "ACCEPTED" },
			},
		]);
	});

	it("never dispatches an invalid ID or an unsupported state", async () => {
		await expect(sendRightNowRequest(0)).rejects.toThrow();
		await expect(
			updateRightNowRequest({
				requestId: Number.MAX_SAFE_INTEGER + 1,
				status: "REJECTED",
			}),
		).rejects.toThrow();
		expect(fetchRestMock).not.toHaveBeenCalled();
	});

	it("does not turn service errors into an empty queue", async () => {
		fetchRestMock.mockResolvedValueOnce(restResponse({ status: 503 }));
		await expect(getReceivedRightNowRequests()).rejects.toThrow();
	});
});
