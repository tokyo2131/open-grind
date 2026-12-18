import type { CallKind } from "./peer-call";

type Ring = {
	id: string;
	from: string;
	to: string;
	kind: CallKind;
	expiresAt: number;
};
type Event =
	| { type: "ringing"; id: string; from: string; kind: CallKind }
	| { type: "join"; id: string; side: "caller" | "callee"; token: string }
	| { type: "ended"; id: string };

type Reservation = {
	caller: string;
	callee: string;
	reap: () => boolean;
	revoke: () => void;
};

/** The transport must supply an authenticated first-party account, not its request body. */
export function createDialDirectory({
	canRing,
	notify,
	reserve,
	now = Date.now,
	timeoutMs = 30_000,
	maxPending = 64,
}: {
	canRing: (from: string, to: string) => boolean;
	notify: (profile: string, event: Event) => boolean;
	reserve: () => Reservation | null;
	now?: () => number;
	timeoutMs?: number;
	maxPending?: number;
}) {
	const pending = new Map<string, Ring>();
	const active = new Map<string, { call: Ring; room: Reservation }>();
	const occupied = new Set<string>();

	function allowed(from: string, to: string): boolean {
		try {
			return canRing(from, to);
		} catch {
			return false;
		}
	}

	function deliver(profile: string, event: Event): boolean {
		try {
			return notify(profile, event);
		} catch {
			return false;
		}
	}

	function remove(call: Ring) {
		pending.delete(call.id);
		active.delete(call.id);
		occupied.delete(call.from);
		occupied.delete(call.to);
	}

	function finish(call: Ring) {
		remove(call);
		const ended = { type: "ended", id: call.id } as const;
		deliver(call.from, ended);
		deliver(call.to, ended);
	}

	function sweep() {
		for (const call of pending.values()) {
			if (call.expiresAt <= now()) finish(call);
		}
		for (const { call, room } of active.values()) {
			if (room.reap()) finish(call);
		}
	}

	return {
		sweep,
		ring(from: string, to: string, kind: CallKind): string | null {
			sweep();
			if (
				from === to ||
				occupied.has(from) ||
				occupied.has(to) ||
				pending.size >= maxPending ||
				!allowed(from, to)
			)
				return null;
			const id = crypto.randomUUID();
			const call = { id, from, to, kind, expiresAt: now() + timeoutMs };
			pending.set(id, call);
			occupied.add(from);
			occupied.add(to);
			if (deliver(to, { type: "ringing", id, from, kind })) return id;
			remove(call);
			return null;
		},
		answer(profile: string, id: string, accept: boolean): boolean {
			sweep();
			const call = pending.get(id);
			if (!call || profile !== call.to) return false;
			if (!accept) {
				finish(call);
				return true;
			}
			if (!allowed(call.from, call.to)) {
				finish(call);
				return false;
			}
			const room = reserve();
			if (!room) {
				finish(call);
				return false;
			}
			pending.delete(id);
			active.set(id, { call, room });
			if (
				deliver(call.to, {
					type: "join",
					id,
					side: "callee",
					token: room.callee,
				}) &&
				deliver(call.from, {
					type: "join",
					id,
					side: "caller",
					token: room.caller,
				})
			)
				return true;
			try {
				room.revoke();
			} finally {
				finish(call);
			}
			return false;
		},
		cancel(profile: string, id: string): boolean {
			sweep();
			const call = pending.get(id);
			if (!call || call.from !== profile) return false;
			finish(call);
			return true;
		},
	};
}
