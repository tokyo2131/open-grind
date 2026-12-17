import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const delayed = vi.hoisted(() => ({
	get: vi.fn(),
	measure: vi.fn(),
	open: vi.fn(),
}));
vi.mock("#lib/api/messaging/messages.ts", async (original) => ({
	...(await original<typeof import("#lib/api/messaging/messages.ts")>()),
	getSingleMessage: delayed.get,
}));
vi.mock("#lib/util/media-dimensions.ts", async (original) => ({
	...(await original<typeof import("#lib/util/media-dimensions.ts")>()),
	measureImage: delayed.measure,
}));
vi.mock("#lib/util/photoswipe/index.ts", async (original) => ({
	...(await original<typeof import("#lib/util/photoswipe/index.ts")>()),
	openLightbox: delayed.open,
}));

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import { apiResponseMessageSchema } from "#lib/model/messaging/messages.ts";
import { resetPlatform, runningOn } from "#lib/test/platform.ts";
import { pointerEvent } from "#lib/test/pointer.ts";
import Message from "./Message.svelte";

const EXPIRING_PHOTO = '[data-slot="expiring-image-message"]';

function renderExpiringPhoto({
	onReply,
	onReact,
}: {
	onReply: () => void;
	onReact?: (reactionId: number) => void;
}) {
	return render(Message, {
		props: {
			message: fixture(),
			isOut: false,
			isRead: null,
			indexInStack: 0,
			stackLength: 1,
			onReply,
			onReact,
		},
	});
}

function fixture() {
	return apiResponseMessageSchema.parse({
		messageId: "m1",
		conversationId: "100001:100002",
		senderId: 100002,
		timestamp: 1_700_000_000_000,
		type: "ExpiringImage",
		body: {
			mediaId: 900_003,
			url: "https://cdns.grindr.com/images/chat/expiring.jpg",
			width: 96,
			height: 96,
			duration: 10_000,
			viewsRemaining: 1,
			expiresAt: null,
			viewed: false,
		},
	});
}

function expiringPhoto(container: HTMLElement): HTMLElement {
	const photo = container.querySelector<HTMLElement>(EXPIRING_PHOTO);
	if (photo === null) throw new Error("Missing expiring photo");
	return photo;
}

beforeEach(() => {
	runningOn("windows");
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	resetPlatform();
});

describe("expiring photo message", () => {
	it("discards a delayed private URL when its owner leaves the account", async () => {
		const response = Promise.withResolvers<unknown>();
		delayed.get.mockReturnValueOnce(response.promise);
		delayed.measure.mockResolvedValue({ width: 96, height: 96 });
		delayed.open.mockResolvedValue(undefined);
		const { container } = renderExpiringPhoto({ onReply: vi.fn() });
		await fireEvent.click(expiringPhoto(container), { detail: 0 });
		await vi.waitFor(() => expect(delayed.get).toHaveBeenCalledTimes(1));
		clearAccountCaches();
		response.resolve({ message: fixture() });
		await response.promise;
		await tick();
		expect(delayed.measure).not.toHaveBeenCalled();
		expect(delayed.open).not.toHaveBeenCalled();
	});

	it("opens one authorized photo and aborts its open viewer on account reset", async () => {
		delayed.get.mockResolvedValueOnce({ message: fixture() });
		delayed.measure.mockResolvedValueOnce({ width: 96, height: 96 });
		delayed.open.mockResolvedValueOnce(undefined);
		const { container } = renderExpiringPhoto({ onReply: vi.fn() });
		await fireEvent.click(expiringPhoto(container), { detail: 0 });
		await vi.waitFor(() => expect(delayed.open).toHaveBeenCalledTimes(1));
		const call = delayed.open.mock.calls[0]![0] as { signal: AbortSignal };
		expect(call.signal.aborted).toBe(false);
		clearAccountCaches();
		await tick();
		expect(call.signal.aborted).toBe(true);
	});

	it("aborts in-flight measurement, then ignores its late dimensions", async () => {
		const measurement = Promise.withResolvers<{
			width: number;
			height: number;
		}>();
		delayed.get.mockResolvedValueOnce({ message: fixture() });
		delayed.measure.mockReturnValueOnce(measurement.promise);
		const { container } = renderExpiringPhoto({ onReply: vi.fn() });
		await fireEvent.click(expiringPhoto(container), { detail: 0 });
		await vi.waitFor(() =>
			expect(delayed.measure).toHaveBeenCalledTimes(1),
		);
		const options = delayed.measure.mock.calls[0]![1] as {
			signal: AbortSignal;
		};
		clearAccountCaches();
		await tick();
		expect(options.signal.aborted).toBe(true);
		measurement.resolve({ width: 96, height: 96 });
		await measurement.promise;
		await tick();
		expect(delayed.open).not.toHaveBeenCalled();
	});

	it("leaves a double click on the photo out of replying to the message", async () => {
		const onReply = vi.fn();
		const { container } = renderExpiringPhoto({ onReply });

		await fireEvent.dblClick(expiringPhoto(container));

		expect(onReply).not.toHaveBeenCalled();
	});

	it("still reacts to a double tap on the photo", () => {
		runningOn("android");
		const onReply = vi.fn();
		const onReact = vi.fn();
		const { container } = renderExpiringPhoto({ onReply, onReact });
		const photo = expiringPhoto(container);

		for (let tap = 0; tap < 2; tap += 1) {
			photo.dispatchEvent(pointerEvent("pointerdown"));
			photo.dispatchEvent(pointerEvent("pointerup"));
		}
		photo.dispatchEvent(
			new MouseEvent("dblclick", { bubbles: true, cancelable: true }),
		);

		expect(onReact).toHaveBeenCalledExactlyOnceWith(1);
		expect(onReply).not.toHaveBeenCalled();
	});
});
