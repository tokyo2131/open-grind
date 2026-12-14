const localRelay = "ws://127.0.0.1:48152/call";
const stagingOrigin =
	"wss://nightgilt-call-staging-261214.ibenriley.workers.dev";

export function testRelayFrom(value: unknown): URL | null {
	if (value === localRelay || value === stagingOrigin) return new URL(value);
	return null;
}

export function callInvitation(
	relay: URL,
	typed: string,
): { endpoint: URL; token: string } | null {
	const input = typed.trim();
	if (relay.href === localRelay && /^[a-f0-9]{64}$/.test(input)) {
		return { endpoint: new URL(localRelay), token: input };
	}
	if (
		relay.origin !== stagingOrigin ||
		relay.username ||
		relay.password ||
		relay.pathname !== "/" ||
		relay.search ||
		relay.hash
	)
		return null;
	const match = /^([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(input);
	const id = match?.[1];
	const token = match?.[2];
	if (!id || !token) return null;
	return { endpoint: new URL("/rooms/" + id, stagingOrigin), token };
}
