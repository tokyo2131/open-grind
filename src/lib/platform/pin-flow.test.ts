import { describe, expect, it } from "vitest";

import {
	deleteDigit,
	PIN_LENGTH,
	pinDraft,
	rejectPin,
	typeDigit,
} from "./pin-flow";

describe("PIN entry", () => {
	it("collects four digits and ignores anything else", () => {
		let draft = pinDraft({ name: "current" });
		for (const digit of ["1", "a", "", "2", "12"]) {
			draft = typeDigit(draft, digit).draft;
		}
		expect(draft.entry).toBe("12");
		draft = deleteDigit(draft);
		expect(draft.entry).toBe("1");
		expect(draft.entry.length).toBeLessThan(PIN_LENGTH);
	});

	it("asks for the new PIN twice and only submits when they match", () => {
		let draft = pinDraft({ name: "choose" });
		for (const digit of ["1", "2", "3", "4"]) {
			const step = typeDigit(draft, digit);
			draft = step.draft;
			expect(step.submit).toBeNull();
		}
		expect(draft.stage).toEqual({ name: "confirm", first: "1234" });
		expect(draft.entry).toBe("");

		for (const digit of ["1", "2", "3"])
			draft = typeDigit(draft, digit).draft;
		const mismatch = typeDigit(draft, "5");
		expect(mismatch.submit).toBeNull();
		expect(mismatch.draft.mismatch).toBe(true);
		expect(mismatch.draft.stage).toEqual({ name: "choose" });
		expect(mismatch.draft.entry).toBe("");

		draft = pinDraft({ name: "confirm", first: "1234" });
		for (const digit of ["1", "2", "3"])
			draft = typeDigit(draft, digit).draft;
		const matched = typeDigit(draft, "4");
		expect(matched.submit).toEqual({ kind: "new", pin: "1234" });
	});

	it("submits the current PIN, then a matching replacement", () => {
		let draft = pinDraft({ name: "current" });
		for (const digit of ["9", "9", "9"])
			draft = typeDigit(draft, digit).draft;
		const current = typeDigit(draft, "9");
		expect(current.submit).toEqual({ kind: "current", pin: "9999" });

		draft = pinDraft({ name: "replacement" });
		for (const digit of ["5", "6", "7", "8"]) {
			draft = typeDigit(draft, digit).draft;
		}
		expect(draft.stage).toEqual({
			name: "confirmReplacement",
			next: "5678",
		});
		for (const digit of ["5", "6", "7"])
			draft = typeDigit(draft, digit).draft;
		expect(typeDigit(draft, "8").submit).toEqual({
			kind: "replacement",
			pin: "5678",
		});
	});

	it("clears a rejected PIN so it can be typed again", () => {
		const draft = rejectPin({
			...pinDraft({ name: "current" }),
			entry: "1234",
		});
		expect(draft.entry).toBe("");
		expect(draft.mismatch).toBe(true);
		expect(typeDigit(draft, "1").draft.mismatch).toBe(false);
	});
});
