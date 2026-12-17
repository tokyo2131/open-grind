import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

it("preserves the original 564 Nightgilt acceptance requirements", () => {
	const baseline = readFileSync(
		path.join(
			import.meta.dirname,
			"../../docs/audit/nightgilt-acceptance-baseline.tsv",
		),
		"utf8",
	).replaceAll("\r\n", "\n");
	// Progress goes in the evidence log; changing the baseline itself requires
	// a reviewed acceptance decision, even when the total count stays the same.
	expect(createHash("sha256").update(baseline).digest("hex")).toBe(
		"8d959b1572f402514db741bcbb2abec60014b77f7a96ae459f78a3c6f55b3ead",
	);
});
