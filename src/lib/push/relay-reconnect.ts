import { pushErrorReason } from "./index";
import type { PushErrorReason, RelayStatus } from "./types";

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

export type RelayEnrolment =
	| "enrolled"
	| "notEnrolled"
	| "authenticationRejected"
	| "broken"
	| "stopped"
	| "unknown";

/**
 * The relay's enrolment as the native layer last reported it. This is the
 * relay registration only: it does not prove a notification was delivered.
 */
export function relayEnrolment(status: RelayStatus | null): RelayEnrolment {
	if (status === null) return "unknown";
	if (status.stopped !== null) return "stopped";
	if (status.broken === "credential-rejected" || status.broken === "account-changed")
		return "authenticationRejected";
	if (status.broken !== null) return "broken";
	return status.paired ? "enrolled" : "notEnrolled";
}

const ENROLMENT: Record<RelayEnrolment, string> = {
	enrolled:
		"Enrolled with the relay. This shows registration, not that a notification arrived.",
	notEnrolled: "Not enrolled with the relay yet.",
	authenticationRejected:
		"The relay rejected this account’s credentials. Reconnect to sign in again.",
	broken: "The relay enrolment broke. Reconnect to set it up again.",
	stopped:
		"The relay is stopped because it failed its security check or is out of date.",
	unknown: "Couldn’t read the relay status.",
};

export function relayEnrolmentText(status: RelayStatus | null): string {
	return ENROLMENT[relayEnrolment(status)];
}
