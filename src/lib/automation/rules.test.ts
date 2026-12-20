import { afterEach, describe, expect, it } from "vitest";

import { readAutomation, ruleMatchesText, upsertAutomationRule } from "./rules";

afterEach(() => {
	localStorage.clear();
});

describe("automation rules", () => {
	it("matches keyword conditions", () => {
		expect(
			ruleMatchesText(
				{
					id: "1",
					enabled: true,
					name: "Spam",
					triggers: ["message_received"],
					keywords: "crypto, cashapp",
					actions: ["block"],
				},
				"Send crypto now",
			),
		).toBe(true);
	});

	it("stores a local rule", () => {
		upsertAutomationRule({
			enabled: true,
			name: "Mute links",
			triggers: ["message_received"],
			keywords: "http",
			actions: ["mute"],
		});
		expect(readAutomation().rules).toHaveLength(1);
	});
});
