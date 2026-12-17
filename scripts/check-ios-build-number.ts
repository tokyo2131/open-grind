// Fails when any iOS Info.plist or project.yml CFBundleVersion disagrees with
// tauri.ios.conf.json's bundle.iOS.bundleVersion.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { buildNumberMismatches, collectSources } from "./lib/ios-build-number";

const root = join(import.meta.dirname, "..");
const { expected, sources } = collectSources((file) =>
	readFileSync(join(root, file), "utf8"),
);
const problems = buildNumberMismatches(expected, sources);

if (problems.length) {
	for (const p of problems) console.error(`\x1b[31merror\x1b[0m: ${p}`);
	process.exit(1);
}
console.log(`iOS build number ${expected} matches in ${sources.length} places`);
