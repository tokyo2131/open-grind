import { pushErrorReason } from "./index";
import type { PushErrorReason } from "./types";

/**
 * Why reconnecting the private relay failed, told apart so the settings can
 * say whether it is a sign-in (authentication) problem, an unreachable relay
 * or an Apple registration problem instead of one catch-all line. The text
 * never includes the error's detail, which can carry tokens or hosts.
 */
export type RelayReconnectFailure =
	| "authentication"
	| "unreachable"
	| "untrusted"
	| "apns"
	| "unknown";

const FAILURE_BY_REASON: Partial<Record<PushErrorReason, RelayReconnectFailure>> =
	{
		relayAccountChanged: "authentication",
		relayRegisterFailed: "authentication",
		relayUnpaired: "authentication",
		relayServerRefused: "authentication",
		relayServerUnavailable: "unreachable",
		relayNetwork: "unreachable",
		relayTimedOut: "unreachable",
		relayServerUnverified: "untrusted",
		relayServerOutdated: "untrusted",
		apnsRegistrationFailed: "apns",
	};

export function relayReconnectFailure(error: unknown): RelayReconnectFailure {
	const reason = pushErrorReason(error);
	return (reason && FAILURE_BY_REASON[reason]) ?? "unknown";
}

const STATUS: Record<RelayReconnectFailure, string> = {
	authentication:
		"The relay didn’t accept this account’s sign-in. Sign in again on the relay, then reconnect.",
	unreachable:
		"Can’t reach the relay. Check that it’s online and your connection works, then reconnect.",
	untrusted:
		"The relay failed its security check, so notifications stay off until it’s updated.",
	apns: "Apple Push Notifications didn’t register this iPhone. Check notification permission, then reconnect.",
	unknown: "Couldn’t reconnect the relay. Try again.",
};

export const RELAY_RECONNECTED = "Relay connection restored.";

export function relayReconnectStatus(error: unknown): string {
	return STATUS[relayReconnectFailure(error)];
}
