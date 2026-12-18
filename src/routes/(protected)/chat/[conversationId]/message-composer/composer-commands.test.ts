import { describe, expect, it } from "vitest";

import { composerCommands, parseComposerCommand } from "./composer-commands";

describe("composer commands", () => {
	it("lists all nine chat actions alongside the two existing media shortcuts", () => {
		expect(composerCommands("/").map(({ alias }) => alias)).toEqual([
			"attach",
			"gif",
			"block",
			"unblock",
			"open",
			"chat",
			"clear",
			"mute",
			"pin",
			"favourite",
			"id",
		]);
	});

	it("supports case-insensitive aliases and profile-ID arguments", () => {
		expect(composerCommands("/st").map(({ alias }) => alias)).toEqual([
			"favourite",
		]);
		expect(parseComposerCommand("/UNBLOCK 123")).toMatchObject({
			command: { alias: "unblock" },
			profileId: 123,
		});
		expect(parseComposerCommand("/fave")).toMatchObject({
			command: { alias: "favourite" },
		});
	});

	it.each([
		"/block -1",
		"/open 0",
		"/unblock 99999999999999999",
		"/chat",
		"/clear 5",
		"/chat 1:2",
		"/block\n21",
	])("does not execute or send malformed reserved input %s", (text) =>
		expect(parseComposerCommand(text)).toBe("invalid"),
	);

	it.each([
		"Looking at /chat",
		"/something",
		"//clear",
		"https://example.com",
	])("keeps non-commands ordinary messages: %s", (text) =>
		expect(parseComposerCommand(text)).toBeNull(),
	);
});
