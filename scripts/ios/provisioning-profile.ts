export const PUSH_ENVIRONMENT = "production";

export type Plist = Record<string, unknown>;

export function validateProvisioningProfile({
	profile,
	signed,
	bundleIdentifier,
	developerTeam,
	appGroup,
	push,
	now = new Date(),
}: {
	profile: Plist;
	signed: Plist;
	bundleIdentifier: string;
	developerTeam: string;
	appGroup: string;
	push: boolean;
	now?: Date;
}): void {
	const expectedIdentifier = `${developerTeam}.${bundleIdentifier}`;
	const entitlements = profile.Entitlements;
	if (
		!entitlements ||
		typeof entitlements !== "object" ||
		Array.isArray(entitlements)
	) {
		throw new Error(`${bundleIdentifier} has no provisioning entitlements`);
	}
	const granted = entitlements as Plist;
	const teams = profile.TeamIdentifier;
	const prefixes = profile.ApplicationIdentifierPrefix;
	if (
		!Array.isArray(teams) ||
		!teams.includes(developerTeam) ||
		!Array.isArray(prefixes) ||
		!prefixes.includes(developerTeam) ||
		granted["com.apple.developer.team-identifier"] !== developerTeam
	) {
		throw new Error(
			`${bundleIdentifier} has a provisioning profile for another team`,
		);
	}
	if (granted["application-identifier"] !== expectedIdentifier) {
		throw new Error(
			`${bundleIdentifier} has an incompatible provisioning application identifier`,
		);
	}
	if (
		profile.ProvisionsAllDevices === true ||
		"ProvisionedDevices" in profile ||
		granted["get-task-allow"] !== false
	) {
		throw new Error(
			`${bundleIdentifier} does not have an App Store distribution profile`,
		);
	}
	const expiration = profile.ExpirationDate;
	if (
		typeof expiration !== "string" ||
		!Number.isFinite(Date.parse(expiration)) ||
		Date.parse(expiration) <= now.getTime()
	) {
		throw new Error(
			`${bundleIdentifier} has an expired or invalid provisioning profile`,
		);
	}
	const groups = granted["com.apple.security.application-groups"];
	if (!Array.isArray(groups) || !groups.includes(appGroup)) {
		throw new Error(
			`${bundleIdentifier} has no provisioned App Group ${appGroup}`,
		);
	}
	if (push && granted["aps-environment"] !== PUSH_ENVIRONMENT) {
		throw new Error(
			`${bundleIdentifier} has no production push entitlement in its profile`,
		);
	}
	for (const key of [
		"application-identifier",
		"com.apple.developer.team-identifier",
		"com.apple.security.application-groups",
		"aps-environment",
	] as const) {
		const value = signed[key];
		if (value === undefined) continue;
		const allowed = granted[key];
		if (Array.isArray(value) && Array.isArray(allowed)) {
			if (value.some((item) => !allowed.includes(item)))
				throw new Error(
					`${bundleIdentifier} has signed ${key} not granted by its profile`,
				);
		} else if (value !== allowed) {
			throw new Error(
				`${bundleIdentifier} has signed ${key} not granted by its profile`,
			);
		}
	}
}
