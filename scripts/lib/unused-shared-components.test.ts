// Register §21 "identify redundant components": a shared component nothing
// imports is dead inherited weight. Keep src/lib/components/shared free of them.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const root = path.join(import.meta.dirname, "../..");
const sharedDir = path.join(root, "src/lib/components/shared");

const walk = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory()
			? walk(path.join(dir, e.name))
			: /\.(svelte|ts)$/.test(e.name) &&
				  !/\.(test|spec)\.ts$/.test(e.name)
				? [path.join(dir, e.name)]
				: [],
	);

describe("shared components", () => {
	it("are each imported by at least one other source file", () => {
		const sources = walk(path.join(root, "src")).map((f) => ({
			f,
			text: readFileSync(f, "utf8"),
		}));
		const shared = readdirSync(sharedDir).filter((n) =>
			n.endsWith(".svelte"),
		);
		const unused = shared.filter((name) => {
			const self = path.join(sharedDir, name);
			const needle = new RegExp(`[/"']${name.replace(".", "\\.")}["']`);
			return !sources.some((s) => s.f !== self && needle.test(s.text));
		});
		expect(unused).toEqual([]);
	});
});
