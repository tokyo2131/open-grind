// Writes docs/audit/inherited-components.md: every frontend component area with
// how many of its source files Nightgilt has changed. "Changed" means the file
// was touched after the Nightgilt release snapshot (BASE) or names Nightgilt;
// everything else is treated as inherited from Open Grind as-is.
// Usage: bun scripts/audit-component-inventory.ts [BASE]
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { classifyAreas, renderInventory } from "./lib/component-inventory";

const root = join(import.meta.dirname, "..");
const base = process.argv[2] ?? "745d5e7";
const git = (...args: string[]) =>
	execFileSync("git", args, { cwd: root, encoding: "utf8" })
		.split("\n")
		.filter(Boolean);

const files = git("ls-files", "src/lib/components", "src/routes");
const changed = new Set([
	...git("diff", "--name-only", `${base}..HEAD`, "--", "src"),
	...git("grep", "-il", "nightgilt", "--", "src"),
]);
const areas = classifyAreas(files, changed);
writeFileSync(
	join(root, "docs/audit/inherited-components.md"),
	renderInventory(areas, base),
);
console.log(`${areas.length} areas written`);
