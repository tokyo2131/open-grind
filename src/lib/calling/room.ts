type Side = "caller" | "callee";
type Signal = { type: "offer" | "answer"; sdp: string } | { type: "hangup" };
type Deliver = (signal: Signal) => void;
const MAX_SDP = 49_152;

function generateSecret(): string {
	return [...crypto.getRandomValues(new Uint8Array(32))]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
}

function readSignal(input: string): Signal | null {
	if (input.length > MAX_SDP + 128) return null;
	try {
		const parsed = JSON.parse(input) as Record<string, unknown> | null;
		if (parsed === null || typeof parsed !== "object") return null;
		if (parsed.type === "hangup") return { type: "hangup" };
		if (
			(parsed.type !== "offer" && parsed.type !== "answer") ||
			typeof parsed.sdp !== "string" ||
			parsed.sdp.length > MAX_SDP ||
			!parsed.sdp.startsWith("v=0")
		)
			return null;
		return { type: parsed.type, sdp: parsed.sdp };
	} catch {
		return null;
	}
}

export function createCallRoom({
	lifetimeMs = 120_000,
	now = Date.now,
}: { lifetimeMs?: number; now?: () => number } = {}) {
	const callerSecret = generateSecret();
	const calleeSecret = generateSecret();
	const expiresAt = now() + lifetimeMs;
	const listeners = new Map<Side, Deliver>();
	let callStage: "new" | "offered" | "active" | "closed" = "new";
	let pendingOffer: Extract<Signal, { sdp: string }> | undefined;

	function close() {
		if (callStage === "closed") return;
		callStage = "closed";
		pendingOffer = undefined;
		const deliver = [...listeners.values()];
		listeners.clear();
		for (const notify of deliver) notify({ type: "hangup" });
	}

	function join(secret: string, receive: Deliver) {
		const valid = callStage === "active" || now() < expiresAt;
		if (!valid) close();
		const side =
			secret === callerSecret
				? "caller"
				: secret === calleeSecret
					? "callee"
					: null;
		if (!side || callStage === "closed" || listeners.has(side)) return null;
		listeners.set(side, receive);
		if (side === "callee" && pendingOffer) {
			receive(pendingOffer);
			pendingOffer = undefined;
		}

		return {
			send(input: string) {
				if (!listeners.has(side)) return false;
				if (callStage !== "active" && now() >= expiresAt) {
					close();
					return false;
				}
				const signal = readSignal(input);
				if (signal === null) return false;
				if (signal.type === "hangup") {
					close();
					return true;
				}
				if (
					side === "caller" &&
					callStage === "new" &&
					signal.type === "offer"
				) {
					callStage = "offered";
					const callee = listeners.get("callee");
					if (callee) callee(signal);
					else pendingOffer = signal;
					return true;
				}
				if (
					side === "callee" &&
					callStage === "offered" &&
					signal.type === "answer"
				) {
					callStage = "active";
					listeners.get("caller")?.(signal);
					return true;
				}
				return false;
			},
			leave: close,
		};
	}

	return { callerSecret, calleeSecret, join, close };
}
