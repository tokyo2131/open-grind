import { expect, test } from "vitest";

import { createCallRoom } from "./room";

test("authenticates both roles and delivers only legal signaling in sequence", () => {
	const room = createCallRoom();
	const incoming: unknown[] = [],
		outgoing: unknown[] = [];
	const offer = { type: "offer", sdp: "v=0\r\n" };
	const answer = { type: "answer", sdp: "v=0\r\n" };
	expect(room.join("invalid", () => {})).toBeNull();
	const a = room.join(room.callerSecret, (s) => incoming.push(s))!;
	expect(room.join(room.callerSecret, () => {})).toBeNull();
	expect(a.send(JSON.stringify(answer))).toBe(false);
	expect(a.send(JSON.stringify(offer))).toBe(true);
	expect(a.send(JSON.stringify(offer))).toBe(false);
	const b = room.join(room.calleeSecret, (s) => outgoing.push(s))!;
	expect(outgoing).toEqual([offer]);
	expect(b.send(JSON.stringify(answer))).toBe(true);
	expect(incoming).toEqual([answer]);
	b.leave();
	expect(incoming).toEqual([answer, { type: "hangup" }]);
	expect(room.join(room.calleeSecret, () => {})).toBeNull();
});

test("expires unanswered invites and refuses oversized signaling", () => {
	let time = 0;
	const room = createCallRoom({ lifetimeMs: 10, now: () => time });
	const a = room.join(room.callerSecret, () => {})!;
	expect(
		a.send(
			JSON.stringify({ type: "offer", sdp: "v=0" + "x".repeat(50_000) }),
		),
	).toBe(false);
	time = 11;
	expect(room.join(room.calleeSecret, () => {})).toBeNull();
	expect(a.send(JSON.stringify({ type: "offer", sdp: "v=0" }))).toBe(false);
});

test("expires active calls and notifies both participants at the hard limit", () => {
	let time = 0;
	const room = createCallRoom({
		lifetimeMs: 10,
		activeLifetimeMs: 30,
		now: () => time,
	});
	const callerSignals: unknown[] = [];
	const calleeSignals: unknown[] = [];
	const caller = room.join(room.callerSecret, (signal) =>
		callerSignals.push(signal),
	)!;
	const callee = room.join(room.calleeSecret, (signal) =>
		calleeSignals.push(signal),
	)!;
	caller.send(JSON.stringify({ type: "offer", sdp: "v=0\r\n" }));
	time = 5;
	callee.send(JSON.stringify({ type: "answer", sdp: "v=0\r\n" }));
	time = 34;
	expect(room.reap()).toBe(false);
	time = 35;
	expect(room.reap()).toBe(true);
	expect(callerSignals.at(-1)).toEqual({ type: "hangup" });
	expect(calleeSignals.at(-1)).toEqual({ type: "hangup" });
	expect(caller.send(JSON.stringify({ type: "hangup" }))).toBe(false);
	expect(room.join(room.callerSecret, () => {})).toBeNull();
});
