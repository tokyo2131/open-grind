// Decides what the call dialog should do on each poll of the peer
// connection's state. Kept pure so recovery timing is testable without
// WebRTC: a brief "disconnected" (Wi-Fi to cellular hand-off, a tunnel) is
// given time to recover on its own before the call is ended.

export const SETUP_TIMEOUT_MS = 25_000;
export const RECOVERY_GRACE_MS = 10_000;

export type CallWatch = {
	phase: "connecting" | "connected";
	startedAt: number;
	/** When the connection dropped to "disconnected", if it has. */
	lostAt: number | null;
};

type EndReason = "connectionLost" | "setupTimedOut";

export type CallStep =
	| { kind: "connected"; watch: CallWatch }
	| { kind: "reconnecting"; watch: CallWatch }
	| { kind: "recovered"; watch: CallWatch }
	| { kind: "wait"; watch: CallWatch }
	| { kind: "end"; reason: EndReason };

export function watchCall(
	watch: CallWatch,
	state: RTCPeerConnectionState | undefined,
	now: number,
): CallStep {
	if (state === "failed" || state === "closed")
		return { kind: "end", reason: "connectionLost" };
	if (state === "connected") {
		const next = { ...watch, phase: "connected" as const, lostAt: null };
		if (watch.phase === "connecting")
			return { kind: "connected", watch: next };
		if (watch.lostAt !== null) return { kind: "recovered", watch: next };
		return { kind: "wait", watch: next };
	}
	if (watch.phase === "connecting") {
		if (now - watch.startedAt >= SETUP_TIMEOUT_MS)
			return { kind: "end", reason: "setupTimedOut" };
		return { kind: "wait", watch };
	}
	if (state === "disconnected" || state === "connecting") {
		if (watch.lostAt === null)
			return { kind: "reconnecting", watch: { ...watch, lostAt: now } };
		if (now - watch.lostAt >= RECOVERY_GRACE_MS)
			return { kind: "end", reason: "connectionLost" };
		return { kind: "wait", watch };
	}
	return { kind: "wait", watch };
}
