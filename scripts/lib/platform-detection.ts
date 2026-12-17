// Register §21 "platform-specific native presentation": every component asks
// src/lib/platform/os.ts which platform it is on (currentPlatform/looksLikeIos)
// so iOS-specific presentation has one switch point. Reading the user agent or
// navigator.platform anywhere else gives a second, inconsistent answer.

export const RAW_PLATFORM_SNIFF =
	/\bnavigator\s*\.\s*(userAgent|platform|userAgentData)\b/;

export const sniffViolations = (files: { path: string; text: string }[]) =>
	files
		.filter((f) => !f.path.startsWith("src/lib/platform/"))
		.filter((f) => RAW_PLATFORM_SNIFF.test(f.text))
		.map((f) => f.path);
