import type { PlainMessageKey } from "#lib/i18n/index.ts";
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

const FAILURE_BY_REASON: Partial<
	Record<PushErrorReason, RelayReconnectFailure>
> = {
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

const STATUS: Record<RelayReconnectFailure, PlainMessageKey> = {
	authentication:
		"settings.notifications.mode.relay.apple.failure.authentication",
	unreachable: "settings.notifications.mode.relay.apple.failure.unreachable",
	untrusted: "settings.notifications.mode.relay.apple.failure.untrusted",
	apns: "settings.notifications.mode.relay.apple.failure.apns",
	unknown: "settings.notifications.mode.relay.apple.failure.unknown",
};

export const RELAY_RECONNECTED_KEY =
	"settings.notifications.mode.relay.apple.reconnected";

export function relayReconnectKey(error: unknown): PlainMessageKey {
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
	if (
		status.broken === "credential-rejected" ||
		status.broken === "account-changed"
	)
		return "authenticationRejected";
	if (status.broken !== null) return "broken";
	return status.paired ? "enrolled" : "notEnrolled";
}

const ENROLMENT: Record<RelayEnrolment, PlainMessageKey> = {
	enrolled: "settings.notifications.mode.relay.apple.enrolment.enrolled",
	notEnrolled:
		"settings.notifications.mode.relay.apple.enrolment.notEnrolled",
	authenticationRejected:
		"settings.notifications.mode.relay.apple.enrolment.authenticationRejected",
	broken: "settings.notifications.mode.relay.apple.enrolment.broken",
	stopped: "settings.notifications.mode.relay.apple.enrolment.stopped",
	unknown: "settings.notifications.mode.relay.apple.enrolment.unknown",
};

export function relayEnrolmentKey(status: RelayStatus | null): PlainMessageKey {
	return ENROLMENT[relayEnrolment(status)];
}

const CONNECTION: Record<RelayEnrolment, PlainMessageKey> = {
	enrolled: "settings.notifications.mode.relay.apple.connection.connected",
	notEnrolled:
		"settings.notifications.mode.relay.apple.connection.notConnected",
	authenticationRejected:
		"settings.notifications.mode.relay.apple.connection.authenticationRejected",
	broken: "settings.notifications.mode.relay.apple.connection.broken",
	stopped: "settings.notifications.mode.relay.apple.connection.stopped",
	unknown: "settings.notifications.mode.relay.apple.connection.unknown",
};

export function relayConnectionKey(
	status: RelayStatus | null,
): PlainMessageKey {
	return CONNECTION[relayEnrolment(status)];
}
