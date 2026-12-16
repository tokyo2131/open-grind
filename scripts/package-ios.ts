import { $ } from "bun";

import { verifyIpa } from "./ios/ipa";
import { XCRUN } from "./lib/xcrun";

const root = Bun.fileURLToPath(new URL("..", import.meta.url)).replace(
	/\/$/,
	"",
);
const usage = "usage: bun run package:ios [-- --testflight [--upload]]";
const IPA = `${root}/src-tauri/gen/apple/build/arm64/Open Grind.ipa`;
const EXPORT_OPTIONS = `${root}/src-tauri/gen/apple/ExportOptions.plist`;
const BUILD_ENVIRONMENT_LEAKS = [
	"DEVELOPER_DIR",
	"SDKROOT",
	"OPEN_GRIND_DEMO",
	"CARGO_ENCODED_RUSTFLAGS",
	"PUBLIC_TEST_INSETS",
];

type AppStoreConnectKey = { id: string; issuer: string; path: string };

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

async function appStoreConnectKey(): Promise<AppStoreConnectKey> {
	const id = Bun.env.APP_STORE_CONNECT_KEY_ID;
	const issuer = Bun.env.APP_STORE_CONNECT_ISSUER;
	if (!id || !issuer) {
		fail(
			"set APP_STORE_CONNECT_KEY_ID and APP_STORE_CONNECT_ISSUER to an App Store Connect team API key with the Admin role, which Xcode needs to create the distribution certificate and profile",
		);
	}
	const path = `${Bun.env.HOME}/.appstoreconnect/private_keys/AuthKey_${id}.p8`;
	if (!(await Bun.file(path).exists())) fail(`${path} is missing`);
	return { id, issuer, path };
}

function buildEnvironment(
	key: AppStoreConnectKey,
	developerDir: string,
): Record<string, string> {
	const inherited = Object.entries(Bun.env).filter(
		(entry): entry is [string, string] =>
			entry[1] !== undefined &&
			!BUILD_ENVIRONMENT_LEAKS.includes(entry[0]),
	);
	return {
		...Object.fromEntries(inherited),
		PATH: ["/usr/bin", "/bin", "/usr/sbin", "/sbin", Bun.env.PATH ?? ""]
			.filter(Boolean)
			.join(":"),
		DEVELOPER_DIR: developerDir,
		APPLE_API_KEY: key.id,
		APPLE_API_ISSUER: key.issuer,
		APPLE_API_KEY_PATH: key.path,
	};
}

if (!Bun.argv.includes("--testflight")) {
	if (Bun.argv.length > 2) fail(usage);
	const sideload = Bun.spawn(["nix", "run", ".#build-ios"], {
		cwd: root,
		stdio: ["inherit", "inherit", "inherit"],
	});
	process.exit(await sideload.exited);
}

const key = await appStoreConnectKey();
const developerDir = (
	await $`/usr/bin/xcode-select -p`.cwd(root).text()
).trim();
if (!developerDir)
	fail("xcode-select did not return an Apple Developer directory");
const environment = buildEnvironment(key, developerDir);
const xcrunPath = (
	await $`command -v xcrun`.cwd(root).env(environment).text()
).trim();
if (xcrunPath !== "/usr/bin/xcrun")
	fail(`Expected Apple xcrun at /usr/bin/xcrun, found ${xcrunPath}`);
const runtimesJson = await $`xcrun simctl list runtimes --json`
	.cwd(root)
	.env(environment)
	.text();
const runtimes = JSON.parse(runtimesJson) as {
	runtimes?: Array<{ name?: string }>;
};
const iosRuntimeCount =
	runtimes.runtimes?.filter((runtime) => runtime.name?.startsWith("iOS"))
		.length ?? 0;
if (iosRuntimeCount === 0)
	fail("Apple xcrun reports no installed iOS simulator runtime");
console.log(
	`PASS: Apple xcrun sees ${iosRuntimeCount} iOS runtime(s) via ${developerDir}`,
);
const iosConfig = await Bun.file(
	`${root}/src-tauri/tauri.ios.conf.json`,
).json();
const appConfig = await Bun.file(`${root}/src-tauri/tauri.conf.json`).json();
const { bundle } = iosConfig;
const bundleVersion: string = bundle.iOS.bundleVersion;
const identity = {
	bundleIdentifier: iosConfig.identifier as string,
	developerTeam: bundle.iOS.developmentTeam as string,
	appGroup: "group.dev.estopia.free-grind.v7ZC5GS4A6N",
	marketingVersion: appConfig.version as string,
};

const exportOptions = Bun.file(EXPORT_OPTIONS);
const committedExportOptions = await exportOptions.text();
// Tauri merges this plist with its generated signing options. Refuse to
// start an expensive archive unless Xcode is explicitly prevented from
// rewriting the build number during App Store distribution export.
const managesVersion = (await import { $ } from "bun";

import { verifyIpa } from "./ios/ipa";
import { XCRUN } from "./lib/xcrun";

const root = Bun.fileURLToPath(new URL("..", import.meta.url)).replace(
	/\/$/,
	"",
);
const usage = "usage: bun run package:ios [-- --testflight [--upload]]";
const IPA = `${root}/src-tauri/gen/apple/build/arm64/Open Grind.ipa`;
const EXPORT_OPTIONS = `${root}/src-tauri/gen/apple/ExportOptions.plist`;
const BUILD_ENVIRONMENT_LEAKS = [
	"DEVELOPER_DIR",
	"SDKROOT",
	"OPEN_GRIND_DEMO",
	"CARGO_ENCODED_RUSTFLAGS",
	"PUBLIC_TEST_INSETS",
];

type AppStoreConnectKey = { id: string; issuer: string; path: string };

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

async function appStoreConnectKey(): Promise<AppStoreConnectKey> {
	const id = Bun.env.APP_STORE_CONNECT_KEY_ID;
	const issuer = Bun.env.APP_STORE_CONNECT_ISSUER;
	if (!id || !issuer) {
		fail(
			"set APP_STORE_CONNECT_KEY_ID and APP_STORE_CONNECT_ISSUER to an App Store Connect team API key with the Admin role, which Xcode needs to create the distribution certificate and profile",
		);
	}
	const path = `${Bun.env.HOME}/.appstoreconnect/private_keys/AuthKey_${id}.p8`;
	if (!(await Bun.file(path).exists())) fail(`${path} is missing`);
	return { id, issuer, path };
}

function buildEnvironment(
	key: AppStoreConnectKey,
	developerDir: string,
): Record<string, string> {
	const inherited = Object.entries(Bun.env).filter(
		(entry): entry is [string, string] =>
			entry[1] !== undefined &&
			!BUILD_ENVIRONMENT_LEAKS.includes(entry[0]),
	);
	return {
		...Object.fromEntries(inherited),
		PATH: ["/usr/bin", "/bin", "/usr/sbin", "/sbin", Bun.env.PATH ?? ""]
			.filter(Boolean)
			.join(":"),
		DEVELOPER_DIR: developerDir,
		APPLE_API_KEY: key.id,
		APPLE_API_ISSUER: key.issuer,
		APPLE_API_KEY_PATH: key.path,
	};
}

if (!Bun.argv.includes("--testflight")) {
	if (Bun.argv.length > 2) fail(usage);
	const sideload = Bun.spawn(["nix", "run", ".#build-ios"], {
		cwd: root,
		stdio: ["inherit", "inherit", "inherit"],
	});
	process.exit(await sideload.exited);
}

const key = await appStoreConnectKey();
const developerDir = (
	await $`/usr/bin/xcode-select -p`.cwd(root).text()
).trim();
if (!developerDir)
	fail("xcode-select did not return an Apple Developer directory");
const environment = buildEnvironment(key, developerDir);
const xcrunPath = (
	await $`command -v xcrun`.cwd(root).env(environment).text()
).trim();
if (xcrunPath !== "/usr/bin/xcrun")
	fail(`Expected Apple xcrun at /usr/bin/xcrun, found ${xcrunPath}`);
const runtimesJson = await $`xcrun simctl list runtimes --json`
	.cwd(root)
	.env(environment)
	.text();
const runtimes = JSON.parse(runtimesJson) as {
	runtimes?: Array<{ name?: string }>;
};
const iosRuntimeCount =
	runtimes.runtimes?.filter((runtime) => runtime.name?.startsWith("iOS"))
		.length ?? 0;
if (iosRuntimeCount === 0)
	fail("Apple xcrun reports no installed iOS simulator runtime");
console.log(
	`PASS: Apple xcrun sees ${iosRuntimeCount} iOS runtime(s) via ${developerDir}`,
);
const iosConfig = await Bun.file(
	`${root}/src-tauri/tauri.ios.conf.json`,
).json();
const appConfig = await Bun.file(`${root}/src-tauri/tauri.conf.json`).json();
const { bundle } = iosConfig;
const bundleVersion: string = bundle.iOS.bundleVersion;
const identity = {
	bundleIdentifier: iosConfig.identifier as string,
	developerTeam: bundle.iOS.developmentTeam as string,
	appGroup: "group.dev.estopia.free-grind.v7ZC5GS4A6N",
	marketingVersion: appConfig.version as string,
};

const exportOptions = Bun.file(EXPORT_OPTIONS);
/usr/bin/plutil -extract manageAppVersionAndBuildNumber raw -o - ${EXPORT_OPTIONS}`.nothrow().quiet());
if (managesVersion.exitCode !== 0 || managesVersion.stdout.toString().trim() !== "false")
	fail("TestFlight export must preserve the declared CFBundleVersion");
if (!/^[1-9][0-9]*$/.test(bundleVersion))
	fail("Invalid declared iOS build number");
console.log(`PASS: export will preserve declared build ${bundleVersion}`);
const licenseSource = `${root}/LICENSE`;
const licenseTarget = `${root}/src-tauri/gen/apple/assets/Open-Grind-LICENSE.txt`;
await $`mkdir -p ${`${root}/src-tauri/gen/apple/assets`}`;
await Bun.write(licenseTarget, Bun.file(licenseSource));
await $`rm -f ${IPA}`;
try {
	const tauri = Bun.env.RUNNER_TEMP
		? [`${Bun.env.RUNNER_TEMP}/testflight-tauri-cli/bin/cargo-tauri`]
		: ["bun", "tauri"];
	if (Bun.env.RUNNER_TEMP && !(await Bun.file(tauri[0]!).exists())) {
		fail("The pinned Tauri extension-signing build is missing");
	}
	await $`${tauri} ios build --target aarch64 --export-method app-store-connect --ci`
		.cwd(root)
		.env(environment);
} finally {
	await Bun.write(exportOptions, committedExportOptions);
}
await verifyIpa({
	ipa: IPA,
	bundleVersion,
	distribution: "testflight",
	identity,
});
console.log(`built ${IPA} (CFBundleVersion ${bundleVersion})`);

const appleTool = [...XCRUN, "altool"];
const args = [
	"--type",
	"ios",
	"--file",
	IPA,
	"--apiKey",
	key.id,
	"--apiIssuer",
	key.issuer,
];
await $`${appleTool} --validate-app ${args}`;
console.log(`PASS: App Store Connect validation for build ${bundleVersion}`);
if (Bun.argv.includes("--upload")) {
	await $`${appleTool} --upload-app ${args}`;
	console.log(
		`PASS: uploaded build ${bundleVersion}; Apple processing is separate`,
	);
}
