import { describe, expect, it } from "vitest";

import { validateTestFlightIconNames } from "./ipa-icons";
import { validateProvisioningProfile } from "./provisioning-profile";

const team = "7ZC5GS4A6N";
const bundle = "dev.estopia.free-grind.v7ZC5GS4A6N";
const group = `group.${bundle}`;
const now = new Date("2026-12-04T00:00:00Z");

function fixture(push: boolean) {
	const granted = {
		"application-identifier": `${team}.${bundle}${push ? "" : ".NotificationService"}`,
		"com.apple.developer.team-identifier": team,
		"com.apple.security.application-groups": [group],
		"get-task-allow": false,
		...(push ? { "aps-environment": "production" } : {}),
	};
	return {
		profile: {
			TeamIdentifier: [team],
			ApplicationIdentifierPrefix: [team],
			ExpirationDate: "2027-12-04T00:00:00Z",
			Entitlements: granted,
		},
		signed: granted,
		bundleIdentifier: `${bundle}${push ? "" : ".NotificationService"}`,
		developerTeam: team,
		appGroup: group,
		push,
		now,
	};
}

describe("validateProvisioningProfile", () => {
	it("accepts compatible app and extension distribution profiles", () => {
		expect(() => validateProvisioningProfile(fixture(true))).not.toThrow();
		expect(() => validateProvisioningProfile(fixture(false))).not.toThrow();
	});

	it("rejects a missing or expired profile", () => {
		const good = fixture(true);
		expect(() =>
			validateProvisioningProfile({ ...good, profile: {} }),
		).toThrow();
		expect(() =>
			validateProvisioningProfile({
				...good,
				profile: {
					...good.profile,
					ExpirationDate: "2025-01-01T00:00:00Z",
				},
			}),
		).toThrow("expired");
	});

	it("rejects another team or bundle, including the extension", () => {
		for (const push of [true, false]) {
			const good = fixture(push);
			expect(() =>
				validateProvisioningProfile({
					...good,
					profile: { ...good.profile, TeamIdentifier: ["OTHER"] },
				}),
			).toThrow("another team");
			expect(() =>
				validateProvisioningProfile({
					...good,
					profile: {
						...good.profile,
						Entitlements: {
							...good.profile.Entitlements,
							"application-identifier": `${team}.other.bundle`,
						},
					},
				}),
			).toThrow("incompatible");
		}
	});

	it("rejects development, device-specific and enterprise profiles", () => {
		const good = fixture(true);
		for (const changes of [
			{ ProvisionedDevices: ["device"] },
			{ ProvisionsAllDevices: true },
			{
				Entitlements: {
					...good.profile.Entitlements,
					"get-task-allow": true,
				},
			},
		]) {
			expect(() =>
				validateProvisioningProfile({
					...good,
					profile: { ...good.profile, ...changes },
				}),
			).toThrow("App Store distribution");
		}
	});

	it("requires the group in both profiles and production APNs in the app profile", () => {
		for (const push of [true, false]) {
			const good = fixture(push);
			expect(() =>
				validateProvisioningProfile({
					...good,
					profile: {
						...good.profile,
						Entitlements: {
							...good.profile.Entitlements,
							"com.apple.security.application-groups": [],
						},
					},
				}),
			).toThrow("provisioned App Group");
		}
		const good = fixture(true);
		expect(() =>
			validateProvisioningProfile({
				...good,
				profile: {
					...good.profile,
					Entitlements: {
						...good.profile.Entitlements,
						"aps-environment": "development",
					},
				},
			}),
		).toThrow("production push");
	});

	it("rejects signed entitlements not granted by the profile", () => {
		const good = fixture(true);
		expect(() =>
			validateProvisioningProfile({
				...good,
				signed: {
					...good.signed,
					"com.apple.security.application-groups": [
						group,
						"group.other",
					],
				},
			}),
		).toThrow("not granted");
	});
});

describe("validateTestFlightIconNames", () => {
	it("requires the original icon to remain primary", () => {
		expect(() =>
			validateTestFlightIconNames({
				primary: "NightIndex",
				alternate: "NightIndex",
			}),
		).toThrow("original app icon");
	});

	it("rejects the missing alternate icon even when the original is intact", () => {
		expect(() =>
			validateTestFlightIconNames({ primary: "AppIcon", alternate: "" }),
		).toThrow("optional Night Index");
	});

	it("accepts both icons without promoting the optional icon", () => {
		expect(() =>
			validateTestFlightIconNames({
				primary: "AppIcon",
				alternate: "NightIndex",
			}),
		).not.toThrow();
	});
});
