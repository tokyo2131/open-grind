import { expect, test, vi } from "vitest";

import { createCallRoomPool } from "./room-pool";

const offer = JSON.stringify({ type: "offer", sdp: "v=0\r\n" });

test("limits rooms, reclaims expired slots and never reuses old invitations", () => {
	let time = 0;
	const pool = createCallRoomPool({
		capacity: 1,
		inviteLifetimeMs: 5,
		now: () => time,
	});
	const first = pool.reserve()!;
	expect(pool.reserve()).toBeNull();
	time = 5;
	const second = pool.reserve()!;
	expect(pool.join(first.caller, vi.fn())).toBeNull();
	expect(pool.join(second.caller, vi.fn())).not.toBeNull();
});

test("isolates concurrent rooms and releases slots on hang-up", () => {
	const pool = createCallRoomPool({ capacity: 2 });
	const first = pool.reserve()!;
	const second = pool.reserve()!;
	const firstCallee = vi.fn();
	const secondCallee = vi.fn();
	const caller = pool.join(first.caller, vi.fn())!;
	pool.join(first.callee, firstCallee);
	pool.join(second.callee, secondCallee);
	expect(caller.send(offer)).toBe(true);
	expect(firstCallee).toHaveBeenCalledOnce();
	expect(secondCallee).not.toHaveBeenCalled();
	caller.leave();
	expect(pool.join(first.callee, vi.fn())).toBeNull();
	expect(pool.reserve()).not.toBeNull();
});

test("shuts down rooms without accepting any new callers", () => {
	const pool = createCallRoomPool();
	const reservation = pool.reserve()!;
	const receive = vi.fn();
	pool.join(reservation.caller, receive);
	pool.close();
	expect(receive).toHaveBeenCalledExactlyOnceWith({ type: "hangup" });
	expect(pool.join(reservation.callee, vi.fn())).toBeNull();
	expect(pool.reserve()).toBeNull();
});
