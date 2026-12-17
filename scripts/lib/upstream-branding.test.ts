import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { countMentions, EN_OPEN_GRIND_CAP } from "./upstream-branding";

const en = path.join(import.meta.dirname, "../../src/lib/i18n/locales/en");
const catalog = (name: string) => readFileSync(path.join(en, name), "utf8");

describe("upstream branding in English strings", () => {
	it("counts mentions case-insensitively", () => {
		expect(
			countMentions([
				'"a": "Open Grind"',
				'"b": "open grind and Open Grind"',
			]),
		).toBe(3);
	});

	it("does not grow past the cap", () => {
		const files = readdirSync(en).filter((f) => f.endsWith(".json"));
		expect(countMentions(files.map(catalog))).toBeLessThanOrEqual(
			EN_OPEN_GRIND_CAP,
		);
	});

	it("names Nightgilt in the iOS-visible recording and session-refresh messages", () => {
		expect(catalog("chat.json")).toContain(
			"Recording stopped because Nightgilt left the screen",
		);
		expect(catalog("feedback.json")).toContain(
			"Nightgilt couldn’t connect to Grindr to refresh your session.",
		);
	});
});
