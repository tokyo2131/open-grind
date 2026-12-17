import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { $ } from "bun";

import { XCRUN } from "../lib/xcrun";
import { validateTestFlightIconNames } from "./ipa-icons";
import {
	type Plist,
	PUSH_ENVIRONMENT,
	validateProvisioningProfile,
} from "./provisioning-profile";

export { validateProvisioningProfile } from "./provisioning-profile";
import {
	importedSymbol,
	undeclaredCategories,
	usedCategories,
} from "./required-reason-apis";

export const IPA_APP = "Payload/Open Grind.app";
export const PLUGINS = "PlugIns";
const MANIFEST = "PrivacyInfo.xcprivacy";
const APP = { path: IPA_APP, executable: "Open Grind" };
const NOTIFICATION_SERVICE = {
	path: `${IPA_APP}/${PLUGINS}/NotificationService.appex`,
	executable: "NotificationService",
};
const FALSE_INFO_PLIST_KEYS = [
	"ITSAppUsesNonExemptEncryption",
	"MKSellsDigitalGoods",
];
const SHARED_VERSION_KEYS = ["CFBundleShortVersionString", "CFBundleVersion"];

export type IpaDistribution = "testflight" | "sideload";

type Bundle = { path: string; executable: string };

type TestFlightIdentity = {
	bundleIdentifier: string;
	developerTeam: string;
	appGroup: string;
	marketingVersion: string;
};

const lines = (output: string) => output.split("\n").filter(Boolean);

async function infoPlistValue({
	bundle,
	key,
}: {
	bundle: string;
	key: string;
}): Promise<string> {
	const read =
		await $`/usr/bin/plutil -extract ${key} raw -o - ${`${bundle}/Info.plist`}`
			.nothrow()
			.quiet();
	return read.stdout.toString().trim();
}

async function signedEntitlements(
	bundle: string,
): Promise<Record<string, unknown>> {
	const signed =
		await $`/usr/bin/codesign -d --entitlements - --xml ${bundle} | /usr/bin/plutil -convert json -o - -`
			.nothrow()
			.quiet();
	if (signed.exitCode !== 0) {
		throw new Error(`${bundle} is not signed with entitlements`);
	}
	return JSON.parse(signed.stdout.toString()) as Record<string, unknown>;
}
async function provisioningProfile(bundle: string): Promise<Plist> {
	const path = `${bundle}/embedded.mobileprovision`;
	if (!existsSync(path))
		throw new Error(`${bundle} has no embedded.mobileprovision`);
	const decoded = await $`/usr/bin/security cms -D -i ${path}`
		.nothrow()
		.quiet();
	if (decoded.exitCode !== 0 || decoded.stdout.length === 0)
		throw new Error(`${bundle} provisioning profile CMS decoding failed`);

	// A full provisioning plist contains dates and certificate data that
	// plutil cannot convert to JSON. Keep only the verifier's input fields.
	const script = fileURLToPath(
		new URL("./profile-fields.py", import.meta.url),
	);
	const parsed = Bun.spawnSync(["/usr/bin/python3", script], {
		stdin: decoded.stdout,
		stdout: "pipe",
		stderr: "pipe",
	});
	if (parsed.exitCode !== 0)
		throw new Error(
			`${bundle} decoded provisioning profile has an invalid plist`,
		);
	return JSON.parse(parsed.stdout.toString()) as Plist;
}

async function requireSignedBundleIdentity({
	bundle,
	bundleIdentifier,
	developerTeam,
	appGroup,
	push = false,
}: {
	bundle: string;
	bundleIdentifier: string;
	developerTeam: string;
	appGroup: string;
	push?: boolean;
}): Promise<Record<string, unknown>> {
	const actualBundleIdentifier = await infoPlistValue({
		bundle,
		key: "CFBundleIdentifier",
	});
	if (actualBundleIdentifier !== bundleIdentifier) {
		throw new Error(
			`${bundle} has bundle ID ${actualBundleIdentifier}, expected ${bundleIdentifier}`,
		);
	}

	const entitlements = await signedEntitlements(bundle);
	const applicationIdentifier = entitlements["application-identifier"];
	const expectedApplicationIdentifier = `${developerTeam}.${bundleIdentifier}`;
	if (applicationIdentifier !== expectedApplicationIdentifier) {
		throw new Error(
			`${bundle} has signed application identifier ${applicationIdentifier}, expected ${expectedApplicationIdentifier}`,
		);
	}

	const signature =
		await $`/usr/bin/codesign -dv --verbose=4 ${bundle}`.quiet();
	if (
		!signature.stderr
			.toString()
			.split("\n")
			.some((line) => line.startsWith("Authority=Apple Distribution:"))
	) {
		throw new Error(
			`${bundle} does not have an Apple Distribution signature`,
		);
	}
	if (
		entitlements["com.apple.developer.team-identifier"] !== developerTeam ||
		entitlements["get-task-allow"] === true
	) {
		throw new Error(
			`${bundle} has invalid distribution team or debugging entitlements`,
		);
	}
	const groups = entitlements["com.apple.security.application-groups"];
	if (!Array.isArray(groups) || !groups.includes(appGroup)) {
		throw new Error(`${bundle} is missing signed App Group ${appGroup}`);
	}
	validateProvisioningProfile({
		profile: await provisioningProfile(bundle),
		signed: entitlements,
		bundleIdentifier,
		developerTeam,
		appGroup,
		push,
	});
	return entitlements;
}

async function requireDeclaredReasons({
	unpacked,
	bundle,
}: {
	unpacked: string;
	bundle: Bundle;
}): Promise<void> {
	const binary = `${unpacked}/${bundle.path}/${bundle.executable}`;
	const manifestPath = `${unpacked}/${bundle.path}/${MANIFEST}`;
	const symbols = new Set(
		lines(await $`${XCRUN} nm -u ${binary}`.text()).map(importedSymbol),
	);
	const strings = new Set(
		lines(await $`${XCRUN} strings -a ${binary}`.text()),
	);
	const manifest = existsSync(manifestPath)
		? JSON.parse(
				await $`/usr/bin/plutil -convert json -o - ${manifestPath}`.text(),
			)
		: {};
	const missing = undeclaredCategories({
		used: usedCategories({ symbols, strings }),
		manifest,
	});
	if (missing.length > 0) {
		throw new Error(
			`${bundle.path} uses required-reason APIs that its ${MANIFEST} does not declare: ${missing.join(", ")}`,
		);
	}
}

async function requireSharedVersions(unpacked: string): Promise<void> {
	for (const key of SHARED_VERSION_KEYS) {
		const app = await infoPlistValue({
			bundle: `${unpacked}/${APP.path}`,
			key,
		});
		const extension = await infoPlistValue({
			bundle: `${unpacked}/${NOTIFICATION_SERVICE.path}`,
			key,
		});
		if (extension !== app) {
			throw new Error(
				`${NOTIFICATION_SERVICE.path} has ${key} ${extension}, the app has ${app}`,
			);
		}
	}
}

async function requireProductionPush(
	entitlements: Record<string, unknown>,
): Promise<void> {
	const environment = entitlements["aps-environment"];
	if (environment !== PUSH_ENVIRONMENT) {
		throw new Error(
			`${APP.path} is signed with aps-environment ${environment}, expected ${PUSH_ENVIRONMENT}`,
		);
	}
}

async function requireNotificationService(
	unpacked: string,
	identity: TestFlightIdentity,
): Promise<void> {
	const app = `${unpacked}/${APP.path}`;
	const extension = `${unpacked}/${NOTIFICATION_SERVICE.path}`;
	if (!existsSync(extension)) {
		throw new Error(`the IPA carries no ${NOTIFICATION_SERVICE.path}`);
	}

	const appEntitlements = await requireSignedBundleIdentity({
		bundle: app,
		bundleIdentifier: identity.bundleIdentifier,
		developerTeam: identity.developerTeam,
		appGroup: identity.appGroup,
		push: true,
	});
	const extensionPoint = await infoPlistValue({
		bundle: extension,
		key: "NSExtension.NSExtensionPointIdentifier",
	});
	const principalClass = await infoPlistValue({
		bundle: extension,
		key: "NSExtension.NSExtensionPrincipalClass",
	});
	if (
		extensionPoint !== "com.apple.usernotifications.service" ||
		principalClass !== "NotificationService"
	) {
		throw new Error(
			`${extension} is not configured as the NotificationService extension`,
		);
	}
	await requireSignedBundleIdentity({
		bundle: extension,
		bundleIdentifier: `${identity.bundleIdentifier}.NotificationService`,
		developerTeam: identity.developerTeam,
		appGroup: identity.appGroup,
	});

	await $`/usr/bin/codesign --verify --deep --strict ${app}`;
	if (!existsSync(`${app}/assets/Open-Grind-LICENSE.txt`)) {
		throw new Error(
			"The distributed app is missing the upstream MIT licence notice",
		);
	}
	await requireSharedVersions(unpacked);
	console.log(
		`PASS: distribution signatures and App Group for ${identity.bundleIdentifier} and NotificationService`,
	);
	await requireDeclaredReasons({ unpacked, bundle: NOTIFICATION_SERVICE });
	await requireProductionPush(appEntitlements);
}

async function requireDistribution({
	unpacked,
	distribution,
	identity,
}: {
	unpacked: string;
	distribution: IpaDistribution;
	identity?: TestFlightIdentity;
}): Promise<void> {
	switch (distribution) {
		case "testflight":
			if (!identity) {
				throw new Error(
					"TestFlight verification requires the expected Apple signing identity",
				);
			}
			await requireNotificationService(unpacked, identity);
			return;
		case "sideload":
			if (existsSync(`${unpacked}/${IPA_APP}/${PLUGINS}`)) {
				throw new Error(`a sideload IPA must not carry ${PLUGINS}`);
			}
			return;
	}
}

export async function verifyIpa({
	ipa,
	bundleVersion,
	distribution,
	identity,
	relayValues,
}: {
	ipa: string;
	bundleVersion: string;
	distribution: IpaDistribution;
	identity?: TestFlightIdentity;
	relayValues?: readonly string[];
}): Promise<void> {
	const unpacked = (await $`mktemp -d`.text()).trim();
	try {
		await $`unzip -q ${ipa} -d ${unpacked}`;
		const app = `${unpacked}/${APP.path}`;
		if (!existsSync(`${app}/${MANIFEST}`)) {
			throw new Error(`${ipa} carries no ${MANIFEST}`);
		}
		for (const key of FALSE_INFO_PLIST_KEYS) {
			if ((await infoPlistValue({ bundle: app, key })) !== "false") {
				throw new Error(`${ipa} must set ${key} to false`);
			}
		}
		const built = await infoPlistValue({
			bundle: app,
			key: "CFBundleVersion",
		});
		if (built !== bundleVersion) {
			throw new Error(
				`${ipa} has CFBundleVersion ${built}, expected ${bundleVersion}`,
			);
		}
		if (distribution === "testflight") {
			if (!identity) {
				throw new Error(
					"TestFlight verification requires the expected Apple signing identity",
				);
			}
			const marketingVersion = await infoPlistValue({
				bundle: app,
				key: "CFBundleShortVersionString",
			});
			if (marketingVersion !== identity.marketingVersion) {
				throw new Error(
					`${ipa} has CFBundleShortVersionString ${marketingVersion}, expected ${identity.marketingVersion}`,
				);
			}
		}
		if (distribution === "testflight") {
			validateTestFlightIconNames({
				primary: await infoPlistValue({
					bundle: app,
					key: "CFBundleIcons.CFBundlePrimaryIcon.CFBundleIconName",
				}),
				alternate: await infoPlistValue({
					bundle: app,
					key: "CFBundleIcons.CFBundleAlternateIcons.NightIndex.CFBundleIconName",
				}),
			});
		}
		if (relayValues !== undefined) {
			const executable = await infoPlistValue({
				bundle: app,
				key: "CFBundleExecutable",
			});
			if (
				!executable ||
				executable.includes("/") ||
				executable === "." ||
				executable === ".."
			)
				throw new Error("Invalid signed app executable name");
			const bytes = Buffer.from(
				await Bun.file(`${app}/${executable}`).arrayBuffer(),
			);
			if (
				relayValues.length !== 3 ||
				relayValues.some(
					(value) => !value || !bytes.includes(Buffer.from(value)),
				)
			)
				throw new Error(
					"Signed app is missing the requested independent relay configuration",
				);
			console.log(
				"PASS: signed app contains all three requested public relay values",
			);
		}
		await requireDeclaredReasons({ unpacked, bundle: APP });
		await requireDistribution({ unpacked, distribution, identity });
	} finally {
		await $`rm -rf ${unpacked}`;
	}
}
