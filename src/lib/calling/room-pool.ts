import { createCallRoom } from "./room";

type Room = ReturnType<typeof createCallRoom>;
type Receive = Parameters<Room["join"]>[1];

export function createCallRoomPool({
	capacity = 32,
	inviteLifetimeMs = 120_000,
	callLifetimeMs = 2_700_000,
	now = Date.now,
}: {
	capacity?: number;
	inviteLifetimeMs?: number;
	callLifetimeMs?: number;
	now?: () => number;
} = {}) {
	if (
		!Number.isSafeInteger(capacity) ||
		capacity < 1 ||
		capacity > 256 ||
		!Number.isSafeInteger(inviteLifetimeMs) ||
		inviteLifetimeMs < 1 ||
		inviteLifetimeMs > 600_000 ||
		!Number.isSafeInteger(callLifetimeMs) ||
		callLifetimeMs < 1 ||
		callLifetimeMs > 3_600_000
	)
		throw new RangeError("Invalid call-room limits");

	const rooms = new Set<Room>();
	const invitations = new Map<string, Room>();
	let stopped = false;

	function sweep() {
		for (const room of rooms) {
			if (!room.reap()) continue;
			invitations.delete(room.callerSecret);
			invitations.delete(room.calleeSecret);
			rooms.delete(room);
		}
	}

	return {
		reserve() {
			if (stopped) return null;
			sweep();
			if (rooms.size >= capacity) return null;
			const room = createCallRoom({
				lifetimeMs: inviteLifetimeMs,
				activeLifetimeMs: callLifetimeMs,
				now,
			});
			rooms.add(room);
			invitations.set(room.callerSecret, room);
			invitations.set(room.calleeSecret, room);
			return {
				caller: room.callerSecret,
				callee: room.calleeSecret,
				reap: room.reap,
				revoke: () => room.close(),
			};
		},
		join(invitation: string, receive: Receive) {
			if (stopped || !/^[a-f0-9]{64}$/.test(invitation)) return null;
			sweep();
			const room = invitations.get(invitation);
			return room?.join(invitation, receive) ?? null;
		},
		sweep,
		close() {
			stopped = true;
			for (const room of rooms) room.close();
			invitations.clear();
			rooms.clear();
		},
	};
}
