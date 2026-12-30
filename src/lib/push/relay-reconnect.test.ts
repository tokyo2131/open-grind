import { describe, expect, it } from "vitest";

import { t } from "#lib/i18n/index.ts";
import {
	relayConnectionKey,
	relayReconnectFailure,
	relayReconnectKey,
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
		const auth = t(relayReconnectKey(pushError("relayAccountChanged")));
		const offline = t(
			relayReconnectKey(pushError("relayServerUnavailable")),
		);

		expect(auth).toMatch(/sign-in/);
		expect(offline).toMatch(/Can’t reach the relay/);
		expect(auth).not.toBe(offline);
	});

	it("names the relay connection separately from enrolment", () => {
		expect(
			t(
				relayConnectionKey({
					paired: true,
					broken: null,
					stopped: null,
				}),
			),
		).toMatch(/Relay connection is registered/);
		expect(
			t(
				relayConnectionKey({
					paired: false,
					broken: null,
					stopped: null,
				}),
			),
		).toMatch(/not set up/);
	});

	it("never repeats the error detail, which can carry credentials", () => {
		const status = t(
			relayReconnectKey(
				pushError(
					"relayRegisterFailed",
					"token=SECRET123 host=relay.local",
				),
			),
		);

		expect(status).not.toContain("SECRET123");
		expect(status).not.toContain("relay.local");
	});
});

describe("relay enrolment", () => {
	it.each([
		[null, "unknown"],
		[{ paired: true, broken: null, stopped: null }, "enrolled"],
		[{ paired: false, broken: null, stopped: null }, "notEnrolled"],
		[
			{ paired: true, broken: "credential-rejected", stopped: null },
			"authenticationRejected",
		],
		[
			{ paired: true, broken: "account-changed", stopped: null },
			"authenticationRejected",
		],
		[{ paired: true, broken: "endpoint-changed", stopped: null }, "broken"],
		[{ paired: true, broken: null, stopped: "outdated" }, "stopped"],
	] as const)("reads %j as %s", async (status, expected) => {
		const { relayEnrolment } = await import("./relay-reconnect");
		expect(relayEnrolment(status)).toBe(expected);
	});

	it("never presents enrolment as proof of delivery", async () => {
		const { relayEnrolmentKey } = await import("./relay-reconnect");
		expect(
			t(relayEnrolmentKey({ paired: true, broken: null, stopped: null })),
		).toMatch(/not that a notification arrived/);
	});
});
