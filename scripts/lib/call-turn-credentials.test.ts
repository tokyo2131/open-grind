import { expect, test } from "vitest";

import { makeTurnCredentialIssuer } from "../calling/turn-credentials";

const options = {
	url: "turns:voice.invalid:5349?transport=tcp",
	secret: "0123456789abcdef0123456789abcdef",
	lifetimeSeconds: 900,
	now: () => 1_700_000_000_000,
};

test("mints the coturn-compatible test vector with a bounded expiration", () => {
	const issue = makeTurnCredentialIssuer(options);
	expect(issue("fedcba9876543210fedcba9876543210")).toEqual({
		urls: options.url,
		username: "1700000900:fedcba9876543210fedcba9876543210",
		credential: "GfUdZiV1vCusxLECj7hGUXyKx1g=",
	});
});

test("refuses plaintext, embedded credentials, excessive expiry or a profile ID", () => {
	expect(() =>
		makeTurnCredentialIssuer({
			...options,
			url: "turn:voice.invalid:3478",
		}),
	).toThrow();
	expect(() =>
		makeTurnCredentialIssuer({ ...options, url: "turns:me@voice.invalid" }),
	).toThrow();
	expect(() =>
		makeTurnCredentialIssuer({ ...options, lifetimeSeconds: 3601 }),
	).toThrow();
	expect(() => makeTurnCredentialIssuer(options)("123456789")).toThrow();
});
