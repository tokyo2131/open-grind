// Register §23 ("stop changing tests to accommodate defective behaviour") and
// §25 ("every test modification must have a documented technical
// justification"): adding tests is always fine, but removing or rewriting an
// existing assertion needs a reason a reviewer can read.

export const TRAILER = "Test-change:";

const TEST_FILE = /(^|\/)[^/]+\.(test|spec|type-test)\.[cm]?[jt]s$/;

export function isTestFile(file: string): boolean {
	return TEST_FILE.test(file);
}

/** Files in a unified diff whose existing test lines were removed or changed. */
export function rewrittenTestFiles(diff: string): string[] {
	const touched = new Set<string>();
	let file: string | null = null;
	for (const line of diff.split("\n")) {
		if (line.startsWith("diff --git ")) {
			const match = / b\/(.+)$/.exec(line);
			file = match?.[1] ?? null;
			continue;
		}
		if (line.startsWith("--- ") || line.startsWith("+++ ")) continue;
		if (file === null || !isTestFile(file)) continue;
		if (line.startsWith("-") && line.slice(1).trim() !== "")
			touched.add(file);
	}
	return [...touched].sort();
}

/** The justifications given in commit messages, one per trailer line. */
export function justifications(messages: readonly string[]): string[] {
	const found: string[] = [];
	for (const message of messages) {
		for (const line of message.split("\n")) {
			const trimmed = line.trim();
			if (!trimmed.startsWith(TRAILER)) continue;
			const reason = trimmed.slice(TRAILER.length).trim();
			if (reason !== "") found.push(reason);
		}
	}
	return found;
}

export type Verdict =
	| { ok: true; rewritten: string[]; reasons: string[] }
	| { ok: false; rewritten: string[] };

export function judge(diff: string, messages: readonly string[]): Verdict {
	const rewritten = rewrittenTestFiles(diff);
	if (rewritten.length === 0) return { ok: true, rewritten, reasons: [] };
	const reasons = justifications(messages);
	return reasons.length > 0
		? { ok: true, rewritten, reasons }
		: { ok: false, rewritten };
}
