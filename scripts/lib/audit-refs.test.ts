import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { auditRefs, staleRef } from "./audit-refs";

const root = path.join(import.meta.dirname, "../..");
const auditDir = path.join(root, "docs/audit");

const lineCount = (p: string) => {
	const abs = path.join(root, p);
	return existsSync(abs)
		? readFileSync(abs, "utf8").split("\n").length
		: undefined;
};

describe("audit citations", () => {
	it("parse single lines and ranges", () => {
		expect(
			auditRefs(
				"d.md",
				"see `src/lib/a.ts:12` and src-tauri/src/lib.rs:272-273.",
			),
		).toEqual([
			{ doc: "d.md", path: "src/lib/a.ts", start: 12, end: 12 },
			{ doc: "d.md", path: "src-tauri/src/lib.rs", start: 272, end: 273 },
		]);
		expect(
			auditRefs("d.md", "src/routes/(protected)/+layout.svelte:3")[0]
				?.path,
		).toBe("src/routes/(protected)/+layout.svelte");
	});

	it("flag missing files and out-of-range lines", () => {
		const count = (p: string) => (p === "a.ts" ? 10 : undefined);
		const ref = { doc: "d", path: "a.ts", start: 1, end: 1 };
		expect(staleRef(ref, count)).toBeUndefined();
		expect(staleRef({ ...ref, end: 11 }, count)).toMatch(/outside/);
		expect(staleRef({ ...ref, path: "b.ts" }, count)).toMatch(
			/does not exist/,
		);
	});

	it("in docs/audit all point at real lines", () => {
		const docs = readdirSync(auditDir).filter((f) => f.endsWith(".md"));
		const refs = docs.flatMap((d) =>
			auditRefs(d, readFileSync(path.join(auditDir, d), "utf8")),
		);
		expect(refs.length).toBeGreaterThan(0);
		expect(refs.map((r) => staleRef(r, lineCount)).filter(Boolean)).toEqual(
			[],
		);
	});
});
