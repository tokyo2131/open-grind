import { describe, expect, it } from "vitest";

import {
	isTestFile,
	judge,
	justifications,
	rewrittenTestFiles,
} from "./test-change-justification";

const diffOf = (file: string, body: string) =>
	`diff --git a/${file} b/${file}\nindex 1..2 100644\n--- a/${file}\n+++ b/${file}\n@@ -1,3 +1,3 @@\n${body}`;

describe("test-change justification", () => {
	it("recognises test files only", () => {
		expect(isTestFile("src/lib/a.test.ts")).toBe(true);
		expect(isTestFile("src/lib/A.svelte.test.ts")).toBe(true);
		expect(isTestFile("e2e/navbar.spec.ts")).toBe(true);
		expect(isTestFile("src/lib/keys.type-test.ts")).toBe(true);
		expect(isTestFile("src/lib/a.ts")).toBe(false);
		expect(isTestFile("src/lib/test-setup.ts")).toBe(false);
	});

	it("lets new tests through without a reason", () => {
		const diff = diffOf(
			"src/a.test.ts",
			' it("x", () => {});\n+it("y", () => {});\n',
		);
		expect(rewrittenTestFiles(diff)).toEqual([]);
		expect(judge(diff, ["feat: add y"])).toEqual({
			ok: true,
			rewritten: [],
			reasons: [],
		});
	});

	it("ignores removed lines outside test files and blank removals", () => {
		const diff =
			diffOf("src/a.ts", "-const a = 1;\n+const a = 2;\n") +
			"\n" +
			diffOf("src/b.test.ts", "-\n+// note\n");
		expect(rewrittenTestFiles(diff)).toEqual([]);
	});

	it("refuses a rewritten assertion with no Test-change trailer", () => {
		const diff = diffOf(
			"src/a.test.ts",
			"-\texpect(x).toBe(1);\n+\texpect(x).toBe(2);\n",
		);
		expect(judge(diff, ["fix: make it green"])).toEqual({
			ok: false,
			rewritten: ["src/a.test.ts"],
		});
	});

	it("refuses an empty Test-change trailer", () => {
		const diff = diffOf("src/a.test.ts", "-\texpect(x).toBe(1);\n");
		expect(judge(diff, ["fix\n\nTest-change:   \n"]).ok).toBe(false);
	});

	it("accepts a rewritten assertion with a documented reason", () => {
		const diff = diffOf("src/a.test.ts", "-\texpect(x).toBe(1);\n");
		const verdict = judge(diff, [
			"fix: rename\n\nTest-change: the label moved to settings.app.pin.a11y.enteredCount\n",
		]);
		expect(verdict).toEqual({
			ok: true,
			rewritten: ["src/a.test.ts"],
			reasons: ["the label moved to settings.app.pin.a11y.enteredCount"],
		});
	});

	it("reads every trailer across commits", () => {
		expect(
			justifications([
				"a\n\nTest-change: one",
				"b",
				"c\nTest-change: two\n",
			]),
		).toEqual(["one", "two"]);
	});
});
