import { afterEach, describe, expect, it, vi } from "vitest";

const profiles = vi.hoisted(() => ({ saveProfilePhotos: vi.fn() }));

vi.mock("#lib/api/users/profiles.ts", () => profiles);

import {
	saveProfilePhotoOrder,
	settledProfileBaseline,
} from "./profile-photo-order";

const { saveProfilePhotos } = profiles;

afterEach(() => vi.clearAllMocks());

describe("saveProfilePhotoOrder", () => {
	it("sends nothing when the photos are as saved", async () => {
		await saveProfilePhotoOrder({
			cacheProfileId: 1,
			saved: ["a", "b"],
			kept: ["a", "b"],
		});

		expect(profiles.saveProfilePhotos).not.toHaveBeenCalled();
	});

	it("sends the new order after a reorder", async () => {
		await saveProfilePhotoOrder({
			cacheProfileId: 1,
			saved: ["a", "b"],
			kept: ["b", "a"],
		});

		expect(profiles.saveProfilePhotos).toHaveBeenCalledWith({
			cacheProfileId: 1,
			mediaHashes: ["b", "a"],
		});
	});

	it("sends the order without a removed photo", async () => {
		await saveProfilePhotoOrder({
			cacheProfileId: 1,
			saved: ["a", "b"],
			kept: ["a", "fresh"],
		});

		expect(profiles.saveProfilePhotos).toHaveBeenCalledWith({
			cacheProfileId: 1,
			mediaHashes: ["a", "fresh"],
		});
	});

	it("unsets every photo when all were removed", async () => {
		await saveProfilePhotoOrder({
			cacheProfileId: 1,
			saved: ["a"],
			kept: [],
		});

		expect(profiles.saveProfilePhotos).toHaveBeenCalledWith({
			cacheProfileId: 1,
			mediaHashes: [],
		});
	});
});

describe("the baseline after a profile save", () => {
	const photo = (mediaHash: string) => ({ mediaHash, pending: false });
	const saved = {
		displayName: "Old",
		medias: [photo("a"), photo("b")],
		removedPhotos: [] as string[],
	};
	const sent = {
		displayName: "New",
		medias: [photo("b"), photo("a")],
		removedPhotos: [] as string[],
	};
	const keptPhotos = [photo("b"), photo("a")];

	it("takes everything that was sent when both parts saved", () => {
		expect(
			settledProfileBaseline({
				saved,
				sent,
				keptPhotos,
				profileSaved: true,
				photosSaved: true,
			}),
		).toEqual({ ...sent, medias: keptPhotos, removedPhotos: [] });
	});

	it("keeps the old baseline when nothing saved, so the edits stay unsaved", () => {
		expect(
			settledProfileBaseline({
				saved,
				sent,
				keptPhotos,
				profileSaved: false,
				photosSaved: false,
			}),
		).toEqual(saved);
	});

	it("records a photo order the server accepted even when the profile fields failed", async () => {
		const baseline = settledProfileBaseline({
			saved,
			sent,
			keptPhotos,
			profileSaved: false,
			photosSaved: true,
		});

		expect(baseline.displayName).toBe("Old");
		expect(baseline.medias.map(({ mediaHash }) => mediaHash)).toEqual([
			"b",
			"a",
		]);

		// Putting the photos back must reach the server, not be skipped.
		await saveProfilePhotoOrder({
			cacheProfileId: 1,
			saved: baseline.medias.map(({ mediaHash }) => mediaHash),
			kept: ["a", "b"],
		});
		expect(saveProfilePhotos).toHaveBeenCalledWith({
			cacheProfileId: 1,
			mediaHashes: ["a", "b"],
		});
	});

	it("records profile fields the server accepted even when the photo order failed", () => {
		const baseline = settledProfileBaseline({
			saved,
			sent,
			keptPhotos,
			profileSaved: true,
			photosSaved: false,
		});

		expect(baseline.displayName).toBe("New");
		expect(baseline.medias).toEqual(saved.medias);
	});
});
