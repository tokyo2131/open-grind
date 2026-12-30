import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const locales = path.join(import.meta.dirname, "locales");

function strings(locale: string): string[] {
	const dir = path.join(locales, locale);
	const found: string[] = [];
	const walk = (value: unknown) => {
		if (typeof value === "string") found.push(value);
		else if (value && typeof value === "object")
			Object.values(value).forEach(walk);
	};
	for (const file of readdirSync(dir)) {
		if (file.endsWith(".json"))
			walk(JSON.parse(readFileSync(path.join(dir, file), "utf8")));
	}
	return found;
}

const kept = (value: string) =>
	/OAuth|reCAPTCHA|FCM|Notifications|translate|traduire|перевести|website|source code|announcements|discussion|Annonces|Объявления|server|serveur|Сервер|сервер|signed by Open Grind|signée par Open Grind|подписан|service by Open Grind|par Open Grind|от Open Grind|copies of Open Grind|add-on for Open Grind/.test(
		value,
	);

describe("the visible app name", () => {
	it("calls this app Nightgilt in child safety and update copy", () => {
		const english = strings("en").join("\n");
		expect(english).toContain("Nightgilt’s child safety contact:");
		expect(english).toContain("No Nightgilt release is published yet");
		expect(english).toContain(
			"Periodically request updates for Nightgilt from git.opengrind.org.",
		);
		expect(english).not.toContain("Open Grind’s child safety contact:");
		expect(english).not.toContain("No Open Grind release is published yet");
	});

	it("keeps upstream, companion, and translation names", () => {
		const english = strings("en").join("\n");
		expect(english).toContain("Help translate Open Grind");
		expect(english).toContain("Open Grind website");
		expect(english).toContain("Open Grind Google OAuth app");
		expect(english).toContain("Open Grind’s server isn’t answering.");
		expect(english).toContain("This build isn’t signed by Open Grind");
	});

	it.each(["fr", "ru"])(
		"does not call this app Open Grind in %s",
		(locale) => {
			const leftover = strings(locale).filter(
				(value) => value.includes("Open Grind") && !kept(value),
			);
			expect(leftover).toEqual([]);
		},
	);
});
