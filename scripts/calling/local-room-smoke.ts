import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";

const key = randomBytes(32).toString("hex");
const server = Bun.spawn(["bun", "scripts/calling/local-room-relay.ts"], {
	env: {
		...process.env,
		NIGHTGILT_CALL_OPERATOR_KEY: key,
		NIGHTGILT_CALL_PORT: "0",
	},
	stdout: "pipe",
	stderr: "inherit",
});
const sockets: WebSocket[] = [];
// Bun extends the standard constructor with this local test-only Origin option.
const BunWebSocket = WebSocket as unknown as {
	new (url: string, options: { headers: Record<string, string> }): WebSocket;
};
const wait = (ms: number) => Bun.sleep(ms);
try {
	const startup = server.stdout.getReader();
	const chunk = await startup.read();
	assert.ok(
		chunk.value,
		"The loopback relay did not announce its bound port",
	);
	const { port } = JSON.parse(new TextDecoder().decode(chunk.value)) as {
		port: number;
	};
	assert.ok(Number.isSafeInteger(port) && port > 0);
	const origin = `http://127.0.0.1:${port}`;
	assert.equal((await fetch(origin + "/health")).ok, true);
	const noKey = await fetch(origin + "/room", { method: "POST" });
	assert.equal(noKey.status, 401);
	const room = async () => {
		const response = await fetch(origin + "/room", {
			method: "POST",
			headers: { Authorization: "Bearer " + key },
		});
		assert.equal(response.status, 201);
		assert.equal(response.headers.get("Cache-Control"), "no-store");
		return (await response.json()) as { caller: string; callee: string };
	};
	const a = await room();
	const b = await room();
	const connect = (token: string) => {
		const ws = new BunWebSocket(`ws://127.0.0.1:${port}/call`, {
			headers: { Origin: origin },
		});
		sockets.push(ws);
		const events: string[] = [];
		ws.onmessage = (event) => events.push(JSON.parse(event.data).type);
		ws.onopen = () => ws.send(token);
		return { ws, events };
	};
	const until = async (current: () => boolean) => {
		for (let i = 0; i < 60; i++) {
			if (current()) return;
			await wait(20);
		}
		assert.fail("Expected local socket event");
	};
	const caller = connect(a.caller);
	const unrelated = connect(b.callee);
	await until(
		() =>
			caller.events.includes("joined") &&
			unrelated.events.includes("joined"),
	);
	caller.ws.send(JSON.stringify({ type: "offer", sdp: "v=0\r\n" }));
	const callee = connect(a.callee);
	await until(() => callee.events.includes("offer"));
	assert.deepEqual(callee.events, ["joined", "offer"]);
	assert.deepEqual(unrelated.events, ["joined"]);
	callee.ws.send(JSON.stringify({ type: "answer", sdp: "v=0\r\n" }));
	await until(() => caller.events.includes("answer"));
	callee.ws.send(JSON.stringify({ type: "hangup" }));
	await until(() => caller.events.includes("hangup"));
	assert.deepEqual(unrelated.events, ["joined"]);
	console.log(
		"Local relay: operator authorisation, two-room isolation, offer/answer, and hang-up passed.",
	);
} finally {
	for (const socket of sockets) socket.close();
	server.kill("SIGTERM");
	await server.exited;
}
