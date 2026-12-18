import { expect, test, vi } from "vitest";

import { createDialDirectory } from "./dial-directory";
import { createCallRoomPool } from "./room-pool";

test("rings the selected account and gives each participant only their own leg after acceptance", () => {
	const notify = vi.fn(() => true);
	const reserve = vi.fn(() => ({
		caller: "caller-token",
		callee: "callee-token",
		reap: () => false,
		revoke: vi.fn(),
	}));
	const calls = createDialDirectory({
		canRing: (from, to) => from === "alice" && to === "ben",
		notify,
		reserve,
	});
	const id = calls.ring("alice", "ben", "voice")!;
	expect(notify).toHaveBeenCalledExactlyOnceWith("ben", {
		type: "ringing",
		id,
		from: "alice",
		kind: "voice",
	});
	expect(reserve).not.toHaveBeenCalled();
	expect(calls.answer("stranger", id, true)).toBe(false);
	expect(calls.answer("ben", id, true)).toBe(true);
	expect(calls.answer("ben", id, true)).toBe(false);
	expect(reserve).toHaveBeenCalledOnce();
	expect(notify).toHaveBeenCalledWith("alice", {
		type: "join",
		id,
		side: "caller",
		token: "caller-token",
	});
	expect(notify).toHaveBeenCalledWith("ben", {
		type: "join",
		id,
		side: "callee",
		token: "callee-token",
	});
});

test("does not allocate a room for a decline, a superseded match or an expired call", () => {
	let time = 0;
	let permitted = true;
	const notify = vi.fn(() => true);
	const reserve = vi.fn(() => ({
		caller: "caller-token",
		callee: "callee-token",
		reap: () => false,
		revoke: vi.fn(),
	}));
	const calls = createDialDirectory({
		canRing: () => permitted,
		notify,
		reserve,
		timeoutMs: 20,
		now: () => time,
	});
	const declined = calls.ring("alice", "ben", "video")!;
	expect(calls.answer("ben", declined, false)).toBe(true);
	expect(notify).toHaveBeenCalledWith("alice", {
		type: "ended",
		id: declined,
	});
	const blocked = calls.ring("alice", "ben", "video")!;
	permitted = false;
	expect(calls.answer("ben", blocked, true)).toBe(false);
	expect(calls.ring("alice", "ben", "video")).toBeNull();
	permitted = true;
	const expired = calls.ring("alice", "ben", "video")!;
	time = 20;
	calls.sweep();
	expect(calls.answer("ben", expired, true)).toBe(false);
	expect(reserve).not.toHaveBeenCalled();
});

test("rejects overlapping, self and unreachable calls without leaking a room", () => {
	const notify = vi.fn((profileId) => profileId !== "offline");
	const reserve = vi.fn(() => null);
	const calls = createDialDirectory({ canRing: () => true, notify, reserve });
	expect(calls.ring("alice", "alice", "voice")).toBeNull();
	expect(calls.ring("alice", "offline", "voice")).toBeNull();
	const id = calls.ring("alice", "ben", "voice")!;
	expect(calls.ring("charlie", "ben", "voice")).toBeNull();
	expect(calls.cancel("charlie", id)).toBe(false);
	expect(calls.cancel("alice", id)).toBe(true);
	expect(reserve).not.toHaveBeenCalled();
	expect(calls.ring("charlie", "ben", "voice")).not.toBeNull();
});

test("revokes both call legs if the caller disconnects before receiving a leg", () => {
	const revoke = vi.fn();
	const notify = vi.fn((profileId: string) => profileId !== "alice");
	const calls = createDialDirectory({
		canRing: () => true,
		notify,
		reserve: () => ({
			caller: "caller-token",
			callee: "callee-token",
			reap: () => false,
			revoke,
		}),
	});
	const id = calls.ring("alice", "ben", "voice")!;
	expect(calls.answer("ben", id, true)).toBe(false);
	expect(revoke).toHaveBeenCalledOnce();
	expect(notify).toHaveBeenLastCalledWith("ben", { type: "ended", id });
});

test("keeps both accounts busy after acceptance until the media room closes", () => {
	const notify = vi
		.fn<
			(
				profile: string,
				event: { type: string; id: string; token?: string },
			) => boolean
		>()
		.mockReturnValue(true);
	const pool = createCallRoomPool();
	const calls = createDialDirectory({
		canRing: () => true,
		notify,
		reserve: () => pool.reserve(),
	});
	const id = calls.ring("alice", "ben", "voice")!;
	expect(calls.answer("ben", id, true)).toBe(true);
	expect(calls.ring("charlie", "alice", "voice")).toBeNull();
	expect(calls.ring("ben", "charlie", "voice")).toBeNull();
	const invitation = notify.mock.calls.find(
		([profile, event]) => profile === "ben" && event.type === "join",
	)?.[1].token;
	if (invitation === undefined)
		throw new Error("Missing accepted call invitation");
	const media = pool.join(invitation, () => {});
	expect(media).not.toBeNull();
	media?.leave();
	calls.sweep();
	expect(notify).toHaveBeenCalledWith("alice", { type: "ended", id });
	expect(notify).toHaveBeenCalledWith("ben", { type: "ended", id });
	expect(calls.ring("charlie", "alice", "voice")).not.toBeNull();
});

test("releases both accounts when accepted invitations expire before anyone joins", () => {
	let time = 0;
	const pool = createCallRoomPool({ inviteLifetimeMs: 100, now: () => time });
	const calls = createDialDirectory({
		canRing: () => true,
		notify: () => true,
		reserve: () => pool.reserve(),
		now: () => time,
	});
	const id = calls.ring("alice", "ben", "voice")!;
	expect(calls.answer("ben", id, true)).toBe(true);
	time = 99;
	expect(calls.ring("charlie", "ben", "voice")).toBeNull();
	time = 100;
	expect(calls.ring("charlie", "ben", "voice")).not.toBeNull();
});
