// docs/audit/*.md cite code as `path:line` or `path:start-end`. A citation that
// points past the end of a file (or at a file that no longer exists) is a
// stale audit, so these helpers let a test catch it.

export type AuditRef = {
	doc: string;
	path: string;
	start: number;
	end: number;
};

const REF =
	/(?<![\w/.-])((?:src|src-tauri|scripts|docs|\.github|e2e|e2e-live)\/[\w@()[\]$./+-]+?\.[a-z]+):(\d+)(?:-(\d+))?/g;

export const auditRefs = (doc: string, markdown: string): AuditRef[] =>
	Array.from(markdown.matchAll(REF), ([, path, start, end]) => {
		if (path === undefined || start === undefined) {
			throw new Error("Audit reference is missing a required capture");
		}
		return { doc, path, start: Number(start), end: Number(end ?? start) };
	});

export const staleRef = (
	ref: AuditRef,
	lineCount: (path: string) => number | undefined,
): string | undefined => {
	const lines = lineCount(ref.path);
	if (lines === undefined) return `${ref.doc}: ${ref.path} does not exist`;
	if (ref.start < 1 || ref.end < ref.start || ref.end > lines)
		return `${ref.doc}: ${ref.path}:${ref.start}${ref.end === ref.start ? "" : `-${ref.end}`} is outside 1-${lines}`;
	return undefined;
};
