import { createCallRoom } from "../../src/lib/calling/room.ts";

const room = createCallRoom();
const clientModule = process.argv[2];
if (!clientModule) throw new Error("Provide the bundled peer-call module");
type Connection = NonNullable<ReturnType<typeof room.join>>;
type SocketState = { member?: Connection };

const server = Bun.serve<SocketState>({
	hostname: "127.0.0.1",
	port: 48152,
	fetch(request, server) {
		const { pathname } = new URL(request.url);
		if (pathname === "/") {
			return new Response(
				"<!doctype html><title>Local call test</title>",
				{ headers: { "Content-Type": "text/html" } },
			);
		}
		if (pathname === "/peer.js")
			return new Response(Bun.file(clientModule), {
				headers: { "Content-Type": "text/javascript" },
			});
		if (
			pathname === "/call" &&
			request.headers.get("Origin") === "http://127.0.0.1:48152" &&
			server.upgrade(request, { data: {} })
		)
			return;
		return new Response(null, { status: 404 });
	},
	websocket: {
		maxPayloadLength: 50_000,
		message(socket, input) {
			if (typeof input !== "string") return socket.close(1003);
			if (socket.data.member) {
				if (!socket.data.member.send(input)) socket.close(1008);
				return;
			}
			const member = room.join(input, (signal) =>
				socket.send(JSON.stringify(signal)),
			);
			if (!member) return socket.close(1008);
			socket.data.member = member;
			socket.send(JSON.stringify({ type: "joined" }));
		},
		close(socket) {
			socket.data.member?.leave();
		},
	},
});
console.log(
	JSON.stringify({
		url: server.url.href,
		caller: room.callerSecret,
		callee: room.calleeSecret,
	}),
);
