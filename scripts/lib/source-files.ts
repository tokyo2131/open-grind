import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const repoRoot = path.join(import.meta.dirname, "../..");

// Every non-test .svelte/.ts file under src/, as repo-relative paths with text.
export const sourceFiles = (dir = "src"): { path: string; text: string }[] => {
	const out: { path: string; text: string }[] = [];
	const walk = (rel: string) => {
		for (const e of readdirSync(path.join(repoRoot, rel), {
			withFileTypes: true,
		})) {
			const p = `${rel}/${e.name}`;
			if (e.isDirectory()) walk(p);
			else if (
				/\.(svelte|ts)$/.test(e.name) &&
				!/\.(test|spec)\.ts$/.test(e.name)
			)
				out.push({
					path: p,
					text: readFileSync(path.join(repoRoot, p), "utf8"),
				});
		}
	};
	walk(dir);
	return out;
};
