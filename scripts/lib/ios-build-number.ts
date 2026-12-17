// The iOS build number (CFBundleVersion) lives in four places. Tauri writes
// tauri.ios.conf.json's bundleVersion into the generated Xcode project, but the
// checked-in Info.plists and project.yml can drift from it, and TestFlight
// rejects an upload whose app and extension build numbers disagree.

export const IOS_BUILD_NUMBER_FILES = {
	conf: "src-tauri/tauri.ios.conf.json",
	plists: [
		"src-tauri/gen/apple/open-grind_iOS/Info.plist",
		"src-tauri/gen/apple/NotificationService/Info.plist",
	],
	projectYml: "src-tauri/gen/apple/project.yml",
} as const;

export const confBuildNumber = (json: string): string | undefined => {
	const value = (
		JSON.parse(json) as { bundle?: { iOS?: { bundleVersion?: unknown } } }
	).bundle?.iOS?.bundleVersion;
	return value === undefined ? undefined : String(value);
};

export const plistBuildNumber = (xml: string): string | undefined =>
	/<key>CFBundleVersion<\/key>\s*<string>([^<]*)<\/string>/.exec(xml)?.[1];

// project.yml declares the value once (an anchor) and aliases it elsewhere;
// every literal CFBundleVersion value is returned so none can slip by.
export const projectYmlBuildNumbers = (yml: string): string[] =>
	[
		...yml.matchAll(
			/^\s*CFBundleVersion:\s*(?:&\w+\s+)?"?([^"\s*][^"\s]*)"?\s*$/gm,
		),
	].map(([, version]) => {
		if (version === undefined)
			throw new Error(
				"iOS build declaration is missing its version capture",
			);
		return version;
	});

export type BuildNumberSource = { file: string; value: string | undefined };

export const buildNumberMismatches = (
	expected: string | undefined,
	sources: BuildNumberSource[],
): string[] => {
	if (!expected)
		return ["tauri.ios.conf.json has no bundle.iOS.bundleVersion"];
	return sources
		.filter((s) => s.value !== expected)
		.map(
			(s) =>
				`${s.file}: CFBundleVersion is ${s.value ?? "missing"}, expected ${expected}`,
		);
};

export const collectSources = (read: (file: string) => string) => {
	const expected = confBuildNumber(read(IOS_BUILD_NUMBER_FILES.conf));
	const sources: BuildNumberSource[] = IOS_BUILD_NUMBER_FILES.plists.map(
		(file) => ({ file, value: plistBuildNumber(read(file)) }),
	);
	const yml = projectYmlBuildNumbers(read(IOS_BUILD_NUMBER_FILES.projectYml));
	if (!yml.length)
		sources.push({
			file: IOS_BUILD_NUMBER_FILES.projectYml,
			value: undefined,
		});
	for (const value of yml)
		sources.push({ file: IOS_BUILD_NUMBER_FILES.projectYml, value });
	return { expected, sources };
};
