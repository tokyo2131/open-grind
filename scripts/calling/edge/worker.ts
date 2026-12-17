import { DurableObject } from "cloudflare:workers";

type Env = { ROOMS: DurableObjectNamespace<CallRoom>; ROOM_ADMIN?: string };
type State = {
	hashes: [string, string];
	expires: number;
	phase: "new" | "offered" | "active";
	pending?: string;
};
type Role = 0 | 1;
const random = (size: number) =>
	[...crypto.getRandomValues(new Uint8Array(size))]
		.map((n) => n.toString(16).padStart(2, "0"))
		.join("");
const hash = async (value: string) =>
	[
		...new Uint8Array(
			await crypto.subtle.digest(
				"SHA-256",
				new TextEncoder().encode(value),
			),
		),
	]
		.map((n) => n.toString(16).padStart(2, "0"))
		.join("");
const notFound = () =>
	new Response(null, {
		status: 404,
		headers: { "Cache-Control": "no-store" },
	});
const json = (value: unknown, status = 200) =>
	Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
async function same(secret: string, supplied: string) {
	if (supplied.length !== secret.length) return false;
	const [a, b] = await Promise.all([hash(secret), hash(supplied)]);
	let diff = 0;
	for (let i = 0; i < a.length; i++)
		diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === "/healthz" && request.method === "GET") {
			return json({
				status: "ok",
				environment: "staging",
				invitesEnabled: !!env.ROOM_ADMIN,
			});
		}
		if (url.pathname === "/test-rooms" && request.method === "POST") {
			if (
				!env.ROOM_ADMIN ||
				!(await same(
					"Bearer " + env.ROOM_ADMIN,
					request.headers.get("authorization") ?? "",
				))
			)
				return notFound();
			const id = random(16),
				caller = random(32),
				callee = random(32);
			const expires = Date.now() + 120_000;
			const room = env.ROOMS.getByName(id);
			await room.initialise(
				[await hash(caller), await hash(callee)],
				expires,
			);
			return json(
				{
					id,
					caller,
					callee,
					expires,
					relay: "wss://" + url.host + "/rooms/" + id,
				},
				201,
			);
		}
		const match = /^\/rooms\/([a-f0-9]{32})$/.exec(url.pathname);
		if (
			!match ||
			request.method !== "GET" ||
			request.headers.get("Upgrade")?.toLowerCase() !== "websocket"
		)
			return notFound();
		if (request.headers.get("Origin") !== "http://127.0.0.1:48152")
			return notFound();
		const id = match[1];
		return id ? env.ROOMS.getByName(id).fetch(request) : notFound();
	},
};

export class CallRoom extends DurableObject<Env> {
	async initialise(hashes: [string, string], expires: number) {
		await this.ctx.storage.put<State>("room", {
			hashes,
			expires,
			phase: "new",
		});
		await this.ctx.storage.setAlarm(expires);
	}

	override async fetch(): Promise<Response> {
		const state = await this.ctx.storage.get<State>("room");
		if (
			!state ||
			state.expires <= Date.now() ||
			this.ctx.getWebSockets().length >= 2
		)
			return notFound();
		const { 0: client, 1: server } = new WebSocketPair();
		this.ctx.acceptWebSocket(server);
		return new Response(null, { status: 101, webSocket: client });
	}

	override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
		const state = await this.ctx.storage.get<State>("room");
		if (
			!state ||
			state.expires <= Date.now() ||
			typeof message !== "string" ||
			message.length > 50_000
		) {
			ws.close(1008, "Invalid session");
			return;
		}
		const peer = (other: Role) =>
			this.ctx
				.getWebSockets()
				.find((socket) => socket.deserializeAttachment() === other);
		const role: Role | null = ws.deserializeAttachment();
		if (role !== 0 && role !== 1) {
			const digest = /^[a-f0-9]{64}$/.test(message)
				? await hash(message)
				: "";
			const index = state.hashes.indexOf(digest);
			if ((index !== 0 && index !== 1) || peer(index)) {
				ws.close(1008, "Invalid invitation");
				return;
			}
			ws.serializeAttachment(index);
			ws.send(JSON.stringify({ type: "joined" }));
			if (index === 1 && state.pending) {
				ws.send(state.pending);
				delete state.pending;
				await this.ctx.storage.put("room", state);
			}
			return;
		}

		let signal: unknown;
		try {
			signal = JSON.parse(message);
		} catch {
			return;
		}
		if (!signal || typeof signal !== "object" || !("type" in signal))
			return;
		if (signal.type === "hangup") {
			await this.alarm();
			return;
		}
		if (
			!("sdp" in signal) ||
			typeof signal.sdp !== "string" ||
			signal.sdp.length > 49_152 ||
			!signal.sdp.startsWith("v=0")
		)
			return;
		const encoded = JSON.stringify({ type: signal.type, sdp: signal.sdp });
		if (role === 0 && signal.type === "offer" && state.phase === "new") {
			state.phase = "offered";
			const other = peer(1);
			if (other) other.send(encoded);
			else state.pending = encoded;
			await this.ctx.storage.put("room", state);
		} else if (
			role === 1 &&
			signal.type === "answer" &&
			state.phase === "offered"
		) {
			state.phase = "active";
			peer(0)?.send(encoded);
			await this.ctx.storage.put("room", state);
		}
	}

	override async webSocketClose(ws: WebSocket) {
		const role: unknown = ws.deserializeAttachment();
		if (role === 0 || role === 1) await this.alarm();
	}

	override async alarm() {
		await this.ctx.storage.deleteAll();
		for (const socket of this.ctx.getWebSockets()) {
			if (socket.readyState !== WebSocket.OPEN) continue;
			try {
				socket.send(JSON.stringify({ type: "hangup" }));
				socket.close(1000, "Room closed");
			} catch {}
		}
	}
}
