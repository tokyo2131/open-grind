// Fails when a branch removes or rewrites existing test lines without a
// `Test-change: <reason>` trailer in one of its commits (register §23/§25).
// Usage: bun scripts/check-test-justification.ts [base-ref]   (default origin/main)
import { judge, TRAILER } from "./lib/test-change-justification";

const base = process.argv[2] ?? process.env.TEST_CHANGE_BASE ?? "origin/main";

async function git(...args: string[]): Promise<string> {
	const proc = Bun.spawn(["git", ...args], {
		stdout: "pipe",
		stderr: "inherit",
	});
	const out = await new Response(proc.stdout).text();
	if ((await proc.exited) !== 0)
		throw new Error(`git ${args.join(" ")} failed`);
	return out;
}

const mergeBase = (await git("merge-base", base, "HEAD")).trim();
const diff = await git(
	"diff",
	"--no-color",
	"--unified=0",
	`${mergeBase}..HEAD`,
);
const log = await git("log", "--format=%B%x00", `${mergeBase}..HEAD`);
const verdict = judge(diff, log.split("\0"));

if (!verdict.ok) {
	console.error(
		`These test files lose or rewrite existing lines:\n  ${verdict.rewritten.join("\n  ")}\n` +
			`Add a "${TRAILER} <technical reason>" trailer to the commit that changes them, ` +
			"or keep the original assertions and add new ones instead.",
	);
	process.exit(1);
}
for (const reason of verdict.reasons) console.log(`${TRAILER} ${reason}`);
console.log(
	verdict.rewritten.length === 0
		? "No existing test lines were removed or rewritten."
		: `Rewritten tests are justified: ${verdict.rewritten.join(", ")}`,
);
