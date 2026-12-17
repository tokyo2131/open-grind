import { createHmac } from "node:crypto";

/** coturn's time-limited credential scheme. Keep the shared secret on the server. */
export function makeTurnCredentialIssuer({
	url,
	secret,
	lifetimeSeconds = 3300,
	now = Date.now,
}: {
	url: string;
	secret: string;
	lifetimeSeconds?: number;
	now?: () => number;
}) {
	const endpoint =
		/^turns:([a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?)(?::([1-9]\d{0,4}))?(?:\?transport=tcp)?$/.exec(
			url,
		);
	if (
		!endpoint ||
		(endpoint[2] && Number(endpoint[2]) > 65_535) ||
		!endpoint[1]?.includes(".") ||
		secret.length < 32 ||
		!Number.isInteger(lifetimeSeconds) ||
		lifetimeSeconds < 60 ||
		lifetimeSeconds > 3600
	)
		throw new Error("Invalid TLS TURN configuration");

	return (participantId: string) => {
		if (!/^[a-f0-9]{32}$/.test(participantId))
			throw new Error("TURN requires an opaque participant ID");
		const seconds = Math.floor(now() / 1000);
		const username = `${seconds + lifetimeSeconds}:${participantId}`;
		const credential = createHmac("sha1", secret)
			.update(username)
			.digest("base64");
		return { urls: url, username, credential };
	};
}
