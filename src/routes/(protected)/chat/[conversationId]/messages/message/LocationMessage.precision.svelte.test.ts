// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("#lib/platform/link-opener.ts", () => ({ openExternalLink: vi.fn() }));

import { apiResponseMessageSchema } from "#lib/model/messaging/messages.ts";
import { resetPlatform, runningOn } from "#lib/test/platform.ts";
import { approximateCoordinates } from "../../message-composer/attachments/location/approximate-location";
import Message from "./Message.svelte";

beforeEach(() => runningOn("ios"));
afterEach(() => {
	cleanup();
	resetPlatform();
});

function renderAt(lat: number, lon: number) {
	return render(Message, {
		props: {
			message: apiResponseMessageSchema.parse({
				type: "Location",
				messageId: "location-precision",
				conversationId: "1:2",
				senderId: 1,
				timestamp: 1_700_000_000_000,
				body: { lat, lon },
			}),
			isOut: true,
			isRead: null,
			indexInStack: 0,
			stackLength: 1,
		},
	});
}

describe("shared location coordinate precision", () => {
	it("shows exactly five decimal places (about a metre) for a precise fix", () => {
		renderAt(53.4807593123, -2.2426305987);

		expect(screen.getByText("53.48076, -2.24263")).toBeTruthy();
	});

	it("pads a short coordinate to five places so every share reads alike", () => {
		renderAt(53.5, -2.25);

		expect(screen.getByText("53.50000, -2.25000")).toBeTruthy();
	});

	it("shows an approximate share at its coarsened point, never the raw fix", () => {
		const raw = { lat: 53.4807593, lon: -2.2426306 };
		const sent = approximateCoordinates(raw);
		renderAt(sent.lat, sent.lon);

		const shown = `${sent.lat.toFixed(5)}, ${sent.lon.toFixed(5)}`;
		expect(screen.getByText(shown)).toBeTruthy();
		expect(screen.queryByText(`${raw.lat.toFixed(5)}, ${raw.lon.toFixed(5)}`))
			.toBeNull();
		expect(Math.abs(sent.lat - raw.lat)).toBeLessThan(0.002);
		expect(Math.abs(sent.lon - raw.lon)).toBeLessThan(0.002);
	});
});
