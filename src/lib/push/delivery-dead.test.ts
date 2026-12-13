import { beforeEach, describe, expect, it, vi } from "vitest";

const { getInstalledVersion } = vi.hoisted(() => ({
	getInstalledVersion: vi.fn<() => Promise<string | null>>(),
}));

vi.mock("#lib/updates/index.ts", () => ({ getInstalledVersion }));

import {
	addonGone,
	fastDeliveryDead,
	relayGone,
} from "#lib/push/delivery-dead.ts";

function pushFailure(reason: string) {
	return { kind: "Push" as const, message: { reason, detail: null } };
}

beforeEach(() => {
	getInstalledVersion.mockReset();
	getInstalledVersion.mockResolvedValue("1.2.3");
});

describe("fast delivery", () => {
	it("treats a broken addon as dead and a timeout as still recoverable", async () => {
		expect(await fastDeliveryDead(pushFailure("addonDisabled"))).toBe(true);
		expect(await fastDeliveryDead(pushFailure("firebaseUnavailable"))).toBe(
			true,
		);
		expect(await fastDeliveryDead(pushFailure("timedOut"))).toBe(false);
		expect(await fastDeliveryDead(new Error("offline"))).toBe(false);
	});

	it("treats a missing addon as dead only when the FCM service is not installed", async () => {
		getInstalledVersion.mockResolvedValue(null);
		expect(await fastDeliveryDead(pushFailure("addonUnavailable"))).toBe(
			true,
		);

		getInstalledVersion.mockResolvedValue("1.2.3");
		expect(await fastDeliveryDead(pushFailure("addonUnavailable"))).toBe(
			false,
		);
	});
});

describe("addon and relay absence", () => {
	it("keeps an addon that was turned off apart from a relay that unpaired", () => {
		expect(addonGone(pushFailure("addonTurnedOff"))).toBe(true);
		expect(addonGone(pushFailure("relayUnpaired"))).toBe(false);
		expect(relayGone(pushFailure("relayUnpaired"))).toBe(true);
		expect(relayGone(pushFailure("relayAccountChanged"))).toBe(true);
		expect(relayGone(pushFailure("addonDisabled"))).toBe(false);
	});
});
