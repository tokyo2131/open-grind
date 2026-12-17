import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getAlbumContent: vi.fn() }));
const dimensions = vi.hoisted(() => ({ measureImage: vi.fn() }));

const failures = vi.hoisted(() => ({ mediaFailure: vi.fn() }));

vi.mock("#lib/api/messaging/albums.ts", () => api);
vi.mock("#lib/platform/media-failure.ts", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("#lib/platform/media-failure.ts")
	>()),
	...failures,
}));
vi.mock("#lib/util/media-dimensions.ts", () => dimensions);
vi.mock("#lib/util/photoswipe/index.ts", () => ({}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import { albumProcessingPlaceholderUrl } from "#lib/demo/mock/albums.ts";
import { proxyMediaUrl } from "#lib/util/media.ts";
import {
	albumPhotoRenewal,
	forgetAlbumSlides,
	loadAlbumSlides,
} from "./album-lightbox";

const ALBUM_ID = 900;

function readyItem({
	contentId,
	contentType,
}: {
	contentId: number;
	contentType: string;
}) {
	const media = `https://example.invalid/${contentId}`;
	return {
		contentId,
		contentType,
		coverUrl: media,
		statusId: 1,
		thumbUrl: media,
		url: media,
		processing: false,
		rejectionId: null,
	};
}

function playedOutVideo(contentId: number) {
	return {
		...readyItem({ contentId, contentType: "video/mp4" }),
		coverUrl: null,
		url: "",
	};
}

function processingVideo(contentId: number) {
	return {
		contentId,
		contentType: "video/mp4",
		coverUrl: albumProcessingPlaceholderUrl,
		statusId: 3,
		thumbUrl: albumProcessingPlaceholderUrl,
		url: albumProcessingPlaceholderUrl,
		processing: true,
		rejectionId: null,
	};
}

function serveAlbum(content: unknown[]) {
	api.getAlbumContent.mockResolvedValue({
		albumId: ALBUM_ID,
		albumViewable: true,
		content,
	});
}

beforeEach(() => {
	forgetAlbumSlides(ALBUM_ID);
	api.getAlbumContent.mockReset();
	dimensions.measureImage.mockReset();
	dimensions.measureImage.mockResolvedValue({ width: 300, height: 400 });
	failures.mediaFailure.mockReset();
});

describe("loadAlbumSlides", () => {
	it("rechecks a profile share instead of using a cached copy after revocation", async () => {
		serveAlbum([readyItem({ contentId: 1, contentType: "image/jpeg" })]);
		await expect(loadAlbumSlides(ALBUM_ID)).resolves.toHaveLength(1);
		api.getAlbumContent.mockRejectedValueOnce(new Error("403"));
		await expect(
			loadAlbumSlides(ALBUM_ID, { fresh: true }),
		).rejects.toThrow("403");
		expect(api.getAlbumContent).toHaveBeenCalledTimes(2);
	});

	it("does not reveal media when the fresh response says the album is locked", async () => {
		api.getAlbumContent.mockResolvedValue({
			albumId: ALBUM_ID,
			albumViewable: false,
			content: [readyItem({ contentId: 1, contentType: "image/jpeg" })],
		});
		await expect(
			loadAlbumSlides(ALBUM_ID, { fresh: true }),
		).rejects.toThrow("no longer shared");
		expect(dimensions.measureImage).not.toHaveBeenCalled();
	});

	it("does not measure album images after the user closes a pending open", async () => {
		const response = Promise.withResolvers<unknown>();
		api.getAlbumContent.mockReturnValueOnce(response.promise);
		const controller = new AbortController();
		const result = loadAlbumSlides(ALBUM_ID, {
			fresh: true,
			signal: controller.signal,
		});
		controller.abort();
		response.resolve({
			albumId: ALBUM_ID,
			albumViewable: true,
			content: [playedOutVideo(7)],
		});
		await expect(result).resolves.toEqual([]);
		expect(dimensions.measureImage).not.toHaveBeenCalled();
	});

	it("opens an album of photos and playable videos without downloading any of them", async () => {
		serveAlbum([
			readyItem({ contentId: 1, contentType: "image/jpeg" }),
			readyItem({ contentId: 2, contentType: "video/mp4" }),
			readyItem({ contentId: 3, contentType: "image/jpeg" }),
		]);

		const slides = await loadAlbumSlides(ALBUM_ID);

		expect(dimensions.measureImage).not.toHaveBeenCalled();
		expect(slides.map(({ width, height }) => [width, height])).toEqual([
			[undefined, undefined],
			[undefined, undefined],
			[undefined, undefined],
		]);
	});

	it("leaves out items that are still processing and never measures the placeholder", async () => {
		serveAlbum([
			readyItem({ contentId: 1, contentType: "image/jpeg" }),
			processingVideo(2),
			readyItem({ contentId: 3, contentType: "video/mp4" }),
		]);

		const slides = await loadAlbumSlides(ALBUM_ID);

		expect(slides.map((slide) => slide.contentId)).toEqual([1, 3]);
		expect(dimensions.measureImage).not.toHaveBeenCalledWith(
			albumProcessingPlaceholderUrl,
		);
	});

	it("opens an album whose video has no plays left by measuring its thumbnail", async () => {
		const playedOut = playedOutVideo(2);
		serveAlbum([
			readyItem({ contentId: 1, contentType: "image/jpeg" }),
			playedOut,
		]);

		const slides = await loadAlbumSlides(ALBUM_ID);

		expect(slides.map((slide) => slide.contentId)).toEqual([1, 2]);
		expect(dimensions.measureImage).toHaveBeenCalledExactlyOnceWith(
			proxyMediaUrl(playedOut.thumbUrl),
		);
	});

	it("opens the album even when a played-out video's thumbnail cannot be measured", async () => {
		serveAlbum([playedOutVideo(1), playedOutVideo(2)]);
		dimensions.measureImage.mockRejectedValueOnce(new Error("gone"));

		const slides = await loadAlbumSlides(ALBUM_ID);

		expect(slides.map(({ width, height }) => [width, height])).toEqual([
			[1080, 1080],
			[300, 400],
		]);
	});

	it("refetches an album that had processing items instead of caching the partial slides", async () => {
		serveAlbum([
			readyItem({ contentId: 1, contentType: "image/jpeg" }),
			processingVideo(2),
		]);

		await loadAlbumSlides(ALBUM_ID);
		await loadAlbumSlides(ALBUM_ID);

		expect(api.getAlbumContent).toHaveBeenCalledTimes(2);
	});

	it("does not return or measure private media when the account changed during the request", async () => {
		const pending = Promise.withResolvers<unknown>();
		api.getAlbumContent.mockReturnValueOnce(pending.promise);
		const loading = loadAlbumSlides(ALBUM_ID, { fresh: true });

		clearAccountCaches();
		pending.resolve({
			albumId: ALBUM_ID,
			albumViewable: true,
			content: [playedOutVideo(1)],
		});

		await expect(loading).resolves.toEqual([]);
		expect(dimensions.measureImage).not.toHaveBeenCalled();
	});

	it("serves a fully ready album from the cache", async () => {
		serveAlbum([readyItem({ contentId: 1, contentType: "image/jpeg" })]);

		await loadAlbumSlides(ALBUM_ID);
		await loadAlbumSlides(ALBUM_ID);

		expect(api.getAlbumContent).toHaveBeenCalledTimes(1);
	});

	it("does not cache slides whose album was forgotten while they were measured", async () => {
		serveAlbum([playedOutVideo(1)]);
		let finishMeasuring!: (dimensions: {
			width: number;
			height: number;
		}) => void;
		dimensions.measureImage.mockReturnValueOnce(
			new Promise((resolve) => (finishMeasuring = resolve)),
		);

		const loading = loadAlbumSlides(ALBUM_ID);
		await vi.waitFor(() =>
			expect(dimensions.measureImage).toHaveBeenCalled(),
		);
		forgetAlbumSlides(ALBUM_ID);
		finishMeasuring({ width: 300, height: 400 });
		await loading;
		await loadAlbumSlides(ALBUM_ID);

		expect(api.getAlbumContent).toHaveBeenCalledTimes(2);
	});
});

describe("albumPhotoRenewal", () => {
	const refused = {
		kind: "status",
		status: 403,
		phase: null,
		host: "d3w4wp6rol9nvz.cloudfront.net",
		signatureExpired: true,
	};

	async function openedAlbum(content: ReturnType<typeof readyItem>[]) {
		serveAlbum(content);
		const slides = await loadAlbumSlides(ALBUM_ID);
		const items = slides.map(({ url, width, height }) => ({
			src: url,
			width,
			height,
		}));
		return { slides, items };
	}

	it("renews a refused photo once and points it at the new url", async () => {
		const photo = readyItem({ contentId: 1, contentType: "image/jpeg" });
		const { slides, items } = await openedAlbum([photo]);
		failures.mediaFailure.mockResolvedValue(refused);
		serveAlbum([{ ...photo, url: `${photo.url}?renewed` }]);
		const renew = albumPhotoRenewal({ albumId: ALBUM_ID, slides, items });
		const refresh = vi.fn();

		await renew({ index: 0, refresh });
		await renew({ index: 0, refresh });

		expect(items[0]?.src).toBe(proxyMediaUrl(`${photo.url}?renewed`));
		expect(refresh).toHaveBeenCalledOnce();
		expect(api.getAlbumContent).toHaveBeenCalledTimes(2);
	});

	it("leaves a photo alone that failed for another reason", async () => {
		const { slides, items } = await openedAlbum([
			readyItem({ contentId: 1, contentType: "image/jpeg" }),
		]);
		failures.mediaFailure.mockResolvedValue({
			...refused,
			kind: "transport",
			status: null,
			signatureExpired: false,
		});
		const refresh = vi.fn();

		await albumPhotoRenewal({ albumId: ALBUM_ID, slides, items })({
			index: 0,
			refresh,
		});

		expect(refresh).not.toHaveBeenCalled();
		expect(api.getAlbumContent).toHaveBeenCalledOnce();
	});

	it("does not request a new signed URL for a viewer from the previous account", async () => {
		const { slides, items } = await openedAlbum([
			readyItem({ contentId: 1, contentType: "image/jpeg" }),
		]);
		failures.mediaFailure.mockResolvedValue(refused);
		const refresh = vi.fn();
		const renew = albumPhotoRenewal({ albumId: ALBUM_ID, slides, items });

		clearAccountCaches();
		await renew({ index: 0, refresh });

		expect(failures.mediaFailure).not.toHaveBeenCalled();
		expect(api.getAlbumContent).toHaveBeenCalledOnce();
		expect(refresh).not.toHaveBeenCalled();
	});

	it("stops the viewer when renewal confirms the share has been revoked", async () => {
		const { slides, items } = await openedAlbum([
			readyItem({ contentId: 1, contentType: "image/jpeg" }),
		]);
		failures.mediaFailure.mockResolvedValue(refused);
		api.getAlbumContent.mockResolvedValueOnce({
			albumId: ALBUM_ID,
			albumViewable: false,
			content: [readyItem({ contentId: 1, contentType: "image/jpeg" })],
		});
		const refresh = vi.fn();
		const onAccessLost = vi.fn();
		const renew = albumPhotoRenewal({
			albumId: ALBUM_ID,
			freshAccess: true,
			slides,
			items,
			onAccessLost,
		});

		await renew({ index: 0, refresh });
		await renew({ index: 0, refresh });

		expect(onAccessLost).toHaveBeenCalledOnce();
		expect(api.getAlbumContent).toHaveBeenCalledTimes(2);
		expect(refresh).not.toHaveBeenCalled();
	});

	it("never renews a video slide", async () => {
		const { slides, items } = await openedAlbum([
			readyItem({ contentId: 1, contentType: "video/mp4" }),
		]);
		const refresh = vi.fn();

		await albumPhotoRenewal({ albumId: ALBUM_ID, slides, items })({
			index: 0,
			refresh,
		});

		expect(failures.mediaFailure).not.toHaveBeenCalled();
		expect(refresh).not.toHaveBeenCalled();
	});
});
