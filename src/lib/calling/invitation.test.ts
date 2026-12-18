import { expect, it } from "vitest";

import { callInvitation, testRelayFrom } from "./invitation.ts";

const staging = "wss://nightgilt-call-staging-261214.ibenriley.workers.dev";
const local = "ws://127.0.0.1:48152/call";
const id = "a".repeat(32);
const token = "b".repeat(64);

it("routes hosted invites only to the exact approved staging origin", () => {
	const relay = testRelayFrom(staging)!;
	expect(callInvitation(relay, id + "." + token)).toEqual({
		endpoint: new URL(staging + "/rooms/" + id),
		token,
	});
	expect(testRelayFrom(staging + ".example.org")).toBeNull();
	expect(callInvitation(relay, staging + "/rooms/" + id)).toBeNull();
	expect(callInvitation(relay, token)).toBeNull();
	expect(
		callInvitation(new URL(staging + "/extra"), id + "." + token),
	).toBeNull();
});

it("keeps local tokens separate and never sends an invitation in the URL", () => {
	const relay = testRelayFrom(local)!;
	expect(callInvitation(relay, token)).toEqual({
		endpoint: new URL(local),
		token,
	});
	expect(callInvitation(relay, id + "." + token)).toBeNull();
});
