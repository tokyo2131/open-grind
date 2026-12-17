import { timingSafeEqual } from "node:crypto";
import { createCallRoomPool } from "../../src/lib/calling/room-pool";

type Pool = ReturnType<typeof createCallRoomPool>;
type Member = NonNullable<ReturnType<Pool["join"]>>;
type SocketData = { member?: Member; joining?: ReturnType<typeof setTimeout> };

const key = process.env.NIGHTGILT_CALL_OPERATOR_KEY;
if (!key || !/^[a-f0-9]{64}$/.test(key))
	throw new Error("A 32-byte operator key is required");
const portSetting = process.env.NIGHTGILT_CALL_PORT ?? "48152";
if (!/^\d{1,5}$/.test(portSetting) || Number(portSetting) > 65_535)
	throw new Error("Invalid loopback port");

const browserOrigin = process.env.NIGHTGILT_CALL_DEV_ORIGIN;
if (
	browserOrigin !== undefined &&
	!/^http:\/\/(?:localhost|127\.0\.0\.1):[1-9]\d{0,4}$/.test(browserOrigin)
)
	throw new Error("A development origin must be loopback HTTP");

const pool = createCallRoomPool();
const sweep = setInterval(() => pool.sweep(), 250);
let waiting = 0;

function authorised(authorization: string | null): boolean {
	if (authorization === null || !/^Bearer [a-f0-9]{64}$/.test(authorization))
		return false;
	return timingSafeEqual(
		Buffer.from(authorization.slice(7), "hex"),
		Buffer.from(key!, "hex"),
	);
}

function stopJoinTimer(socket: { data: SocketData }): void {
	if (socket.data.joining === undefined) return;
	clearTimeout(socket.data.joining);
	socket.data.joining = undefined;
	waiting--;
}

const server = Bun.serve<SocketData>({
	hostname: "127.0.0.1",
	port: Number(portSetting),
	fetch(request, server) {
		const { pathname, search } = new URL(request.url);
		if (search) return new Response(null, { status: 404 });
		if (pathname === "/health" && request.method === "GET")
			return Response.json({ ready: true });
		if (pathname === "/room" && request.method === "POST") {
			if (!authorised(request.headers.get("Authorization")))
				return new Response(null, { status: 401 });
			const invitation = pool.reserve();
			if (!invitation) return new Response(null, { status: 429 });
			return Response.json(invitation, {
				status: 201,
				headers: { "Cache-Control": "no-store" },
			});
		}
		if (
			pathname === "/call" &&
			request.method === "GET" &&
			(request.headers.get("Origin") ===
				`http://127.0.0.1:${server.port}` ||
				(browserOrigin !== undefined &&
					request.headers.get("Origin") === browserOrigin)) &&
			waiting < 64 &&
			server.upgrade(request, { data: {} })
		)
			return;
		return new Response(null, { status: 404 });
	},
	websocket: {
		maxPayloadLength: 50_000,
		idleTimeout: 60,
		open(socket) {
			if (waiting >= 64) return socket.close(1008);
			waiting++;
			socket.data.joining = setTimeout(() => socket.close(1008), 5000);
		},
		message(socket, input) {
			if (typeof input !== "string") return socket.close(1003);
			if (socket.data.member) {
				if (!socket.data.member.send(input)) socket.close(1008);
				return;
			}
			stopJoinTimer(socket);
			const queued: string[] = [];
			let ready = false;
			const member = pool.join(input, (signal) => {
				const payload = JSON.stringify(signal);
				if (!ready) queued.push(payload);
				else socket.send(payload);
				if (ready && signal.type === "hangup") socket.close(1000);
			});
			if (!member) return socket.close(1008);
			socket.data.member = member;
			socket.send(JSON.stringify({ type: "joined" }));
			ready = true;
			for (const payload of queued) socket.send(payload);
		},
		close(socket) {
			stopJoinTimer(socket);
			socket.data.member?.leave();
		},
	},
});

console.log(JSON.stringify({ port: server.port }));

function end() {
	clearInterval(sweep);
	pool.close();
	void server.stop(true);
}

process.once("SIGTERM", end);
process.once("SIGINT", end);
