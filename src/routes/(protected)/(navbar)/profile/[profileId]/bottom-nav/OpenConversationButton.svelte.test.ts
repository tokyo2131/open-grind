// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";

import OpenConversationButton from "./OpenConversationButton.svelte";

afterEach(() => cleanup());

describe("OpenConversationButton", () => {
	it("is an inline Message action linking to the shared conversation", () => {
		render(OpenConversationButton, {
			props: { profileId: 900, ourProfileId: 42, inline: true },
		});

		const link = screen.getByRole("link", { name: "Message" });
		expect(link.getAttribute("href")).toBe("/chat/42:900");
	});

	it("orders the conversation ID the same way from either side", () => {
		render(OpenConversationButton, {
			props: { profileId: 42, ourProfileId: 900, inline: true },
		});

		expect(
			screen.getByRole("link", { name: "Message" }).getAttribute("href"),
		).toBe("/chat/42:900");
	});

	it("reads as a write-a-message field in the bottom bar", () => {
		render(OpenConversationButton, {
			props: { profileId: 900, ourProfileId: 42 },
		});

		const link = screen.getByRole("link", { name: "Write a message…" });
		expect(link.getAttribute("href")).toBe("/chat/42:900");
	});

	it("keeps a touch target of at least 44 points", () => {
		render(OpenConversationButton, {
			props: { profileId: 900, ourProfileId: 42, inline: true },
		});

		expect(screen.getByRole("link").className).toContain("min-h-11");
	});
});
