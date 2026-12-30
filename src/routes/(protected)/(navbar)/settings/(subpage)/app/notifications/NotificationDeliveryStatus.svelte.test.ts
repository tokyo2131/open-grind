// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import NotificationDeliveryStatus from "./NotificationDeliveryStatus.svelte";

const { shown } = vi.hoisted(() => ({ shown: vi.fn<() => Promise<number>>() }));
vi.mock("#lib/push/index.ts", () => ({ deliveredNotificationCount: shown }));

beforeEach(() => {
	shown.mockReset();
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

it("says delivery is unconfirmed when no notification is showing", async () => {
	shown.mockResolvedValue(0);
	render(NotificationDeliveryStatus);
	await expect(
		screen.findByText(
			"No notification is showing on this iPhone, so delivery is not confirmed.",
		),
	).resolves.toBeTruthy();
	expect(
		screen.queryByText(
			"A notification is showing on this iPhone. That is the last delivery this device can confirm.",
		),
	).toBeNull();
});

it("reports a showing notification as the delivery this device can confirm", async () => {
	shown.mockResolvedValue(1);
	render(NotificationDeliveryStatus);
	await expect(
		screen.findByText(
			"A notification is showing on this iPhone. That is the last delivery this device can confirm.",
		),
	).resolves.toBeTruthy();
});

it("does not treat a failed read as confirmed delivery", async () => {
	shown.mockRejectedValue(new Error("no answer"));
	render(NotificationDeliveryStatus);
	await expect(
		screen.findByText(
			"Couldn’t read whether a notification is showing on this iPhone.",
		),
	).resolves.toBeTruthy();
	shown.mockResolvedValue(0);
	await fireEvent.click(
		screen.getByRole("button", { name: "Retry delivery status" }),
	);
	await expect(
		screen.findByText(
			"No notification is showing on this iPhone, so delivery is not confirmed.",
		),
	).resolves.toBeTruthy();
});

it("does not show a late delivery answer in an old account’s settings", async () => {
	const pending = Promise.withResolvers<number>();
	shown.mockReturnValueOnce(pending.promise);
	render(NotificationDeliveryStatus);
	await vi.waitFor(() => expect(shown).toHaveBeenCalledOnce());
	clearAccountCaches();
	pending.resolve(1);
	await tick();
	expect(
		screen.queryByText(
			"A notification is showing on this iPhone. That is the last delivery this device can confirm.",
		),
	).toBeNull();
});
