import { describe, expect, it } from "vitest";

import { sharedProfileAlbums } from "./shared-profile-albums";

const share = {
	type: "Album",
	conversationId: "1:2",
	senderId: 2,
	timestamp: 1,
	unsent: false,
	body: {
		albumId: 7,
		ownerProfileId: 2,
		isViewable: true,
		expiresAt: null,
		expirationType: "INDEFINITE",
		viewableUntil: null,
		hasPhoto: true,
		hasVideo: false,
		coverUrl: "https://example.test/private",
	},
};

const choose = (messages: unknown[]) =>
	sharedProfileAlbums(messages, { conversationId: "1:2", profileId: 2 });

describe("albums shared with this account in the profile's chat", () => {
	it("keeps the eligible share without leaking its cover URL", () => {
		expect(choose([share])).toEqual([
			{ id: 7, hasPhoto: true, hasVideo: false },
		]);
	});

	it("does not show the viewer's or any other conversation's album", () => {
		expect(
			choose([
				{ ...share, senderId: 1 },
				{ ...share, conversationId: "2:3" },
				{ ...share, body: { ...share.body, ownerProfileId: 3 } },
			]),
		).toEqual([]);
	});

	it("does not show timed, one-time, unsent or revoked shares", () => {
		expect(
			choose([
				{ ...share, type: "ExpiringAlbumV2" },
				{ ...share, unsent: true },
				{ ...share, body: { ...share.body, viewableUntil: 55 } },
				{ ...share, body: { ...share.body, isViewable: false } },
				{ ...share, body: { ...share.body, expirationType: "ONCE" } },
			]),
		).toEqual([]);
	});

	it("does not resurrect an older share when a newer one is locked", () => {
		expect(
			choose([
				share,
				{
					...share,
					timestamp: 2,
					body: { ...share.body, isViewable: false },
				},
			]),
		).toEqual([]);
	});
});
