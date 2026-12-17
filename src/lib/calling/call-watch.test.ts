import { expect, test } from "vitest";

import {
	type CallWatch,
	RECOVERY_GRACE_MS,
	SETUP_TIMEOUT_MS,
	watchCall,
} from "./call-watch.ts";

const connecting: CallWatch = {
	phase: "connecting",
	startedAt: 0,
	lostAt: null,
};

test("a call that connects reports connected once", () => {
	const step = watchCall(connecting, "connected", 100);
	expect(step.kind).toBe("connected");
	if (step.kind !== "connected") return;
	expect(watchCall(step.watch, "connected", 200).kind).toBe("wait");
});

test("a brief disconnect recovers without ending the call", () => {
	const live: CallWatch = { phase: "connected", startedAt: 0, lostAt: null };
	const lost = watchCall(live, "disconnected", 1_000);
	expect(lost).toEqual({
		kind: "reconnecting",
		watch: { ...live, lostAt: 1_000 },
	});
	if (lost.kind !== "reconnecting") return;
	const still = watchCall(
		lost.watch,
		"disconnected",
		1_000 + RECOVERY_GRACE_MS - 1,
	);
	expect(still.kind).toBe("wait");
	const back = watchCall(lost.watch, "connected", 5_000);
	expect(back).toEqual({ kind: "recovered", watch: live });
});

test("a disconnect that outlasts the grace period ends the call", () => {
	const lost: CallWatch = { phase: "connected", startedAt: 0, lostAt: 1_000 };
	expect(watchCall(lost, "disconnected", 1_000 + RECOVERY_GRACE_MS)).toEqual({
		kind: "end",
		reason: "connectionLost",
	});
});

test("failed or closed ends immediately; setup has its own deadline", () => {
	const live: CallWatch = { phase: "connected", startedAt: 0, lostAt: null };
	expect(watchCall(live, "failed", 1).kind).toBe("end");
	expect(watchCall(connecting, "closed", 1).kind).toBe("end");
	expect(watchCall(connecting, "connecting", SETUP_TIMEOUT_MS - 1).kind).toBe(
		"wait",
	);
	expect(watchCall(connecting, "new", SETUP_TIMEOUT_MS)).toEqual({
		kind: "end",
		reason: "setupTimedOut",
	});
});

test("peer renegotiation after a live call has the same bounded recovery window", () => {
	const live: CallWatch = { phase: "connected", startedAt: 0, lostAt: null };
	const recovering: CallWatch = { ...live, lostAt: 1_000 };
	expect(watchCall(live, "connecting", 1_000)).toEqual({
		kind: "reconnecting",
		watch: recovering,
	});
	expect(
		watchCall(recovering, "connecting", 1_000 + RECOVERY_GRACE_MS - 1).kind,
	).toBe("wait");
	expect(
		watchCall(recovering, "connecting", 1_000 + RECOVERY_GRACE_MS).kind,
	).toBe("end");
	expect(watchCall(recovering, "connected", 5_000)).toEqual({
		kind: "recovered",
		watch: live,
	});
});
