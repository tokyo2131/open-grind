import { describe, expect, it } from "vitest";

import {
	relayReconnectFailure,
	relayReconnectStatus,
} from "./relay-reconnect";
import type { PushErrorReason } from "./types";

const pushError = (reason: PushErrorReason, detail: string | null = null) => ({
	kind: "Push" as const,
	message: { reason, detail },
});

describe("relay reconnect failures", () => {
	it.each([
		["relayAccountChanged", "authentication"],
		["relayRegisterFailed", "authentication"],
		["relayUnpaired", "authentication"],
		["relayServerRefused", "authentication"],
		["relayServerUnavailable", "unreachable"],
		["relayNetwork", "unreachable"],
		["relayTimedOut", "unreachable"],
		["relayServerUnverified", "untrusted"],
		["apnsRegistrationFailed", "apns"],
		["failed", "unknown"],
	] as const)("reads %s as a %s failure", (reason, failure) => {
		expect(relayReconnectFailure(pushError(reason))).toBe(failure);
	});

	it("reads an error that isn’t a push error as unknown", () => {
		expect(relayReconnectFailure(new Error("boom"))).toBe("unknown");
		expect(relayReconnectFailure(undefined)).toBe("unknown");
	});

	it("tells an authentication failure apart from an unreachable relay", () => {
		const auth = relayReconnectStatus(pushError("relayAccountChanged"));
		const offline = relayReconnectStatus(pushError("relayServerUnavailable"));

		expect(auth).toMatch(/sign-in/);
		expect(offline).toMatch(/Can’t reach the relay/);
		expect(auth).not.toBe(offline);
	});

	it("never repeats the error detail, which can carry credentials", () => {
		const status = relayReconnectStatus(
			pushError("relayRegisterFailed", "token=SECRET123 host=relay.local"),
		);

		expect(status).not.toContain("SECRET123");
		expect(status).not.toContain("relay.local");
	});
});
