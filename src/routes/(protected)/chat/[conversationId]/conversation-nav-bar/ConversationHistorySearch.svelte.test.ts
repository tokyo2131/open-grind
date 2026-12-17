// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import ConversationHistorySearch from "./ConversationHistorySearch.svelte";

const text = (messageId: string, value: string) => ({
	messageId,
	type: "Text",
	body: { text: value },
});

// Newest first, as conversation state holds them.
const messages = [
	text("m5", "dinner later?"),
	text("m4", "sounds good"),
	text("m3", "Dinner at 8"),
	{ messageId: "m2", type: "Image", body: {} },
	text("m1", "what about dinner"),
];

afterEach(() => cleanup());

async function openSearch(jump = vi.fn().mockResolvedValue(true)) {
	render(ConversationHistorySearch, { props: { messages, jump } });
	await fireEvent.click(screen.getByRole("button", { name: "Search messages" }));
	const field = screen.getByRole("searchbox", {
		name: "Search this conversation",
	});
	return { jump, field };
}

it("jumps to the newest Text match and steps through older and newer matches", async () => {
	const { jump, field } = await openSearch();
	expect(document.activeElement).toBe(field);
	await fireEvent.input(field, { target: { value: "dinner" } });
	await vi.waitFor(() => expect(jump).toHaveBeenLastCalledWith("m5"));
	expect(screen.getByText("1 of 3")).toBeTruthy();

	await fireEvent.click(screen.getByRole("button", { name: "Older match" }));
	expect(jump).toHaveBeenLastCalledWith("m3");
	expect(screen.getByText("2 of 3")).toBeTruthy();

	await fireEvent.keyDown(field, { key: "Enter" });
	expect(jump).toHaveBeenLastCalledWith("m1");

	await fireEvent.click(screen.getByRole("button", { name: "Newer match" }));
	expect(jump).toHaveBeenLastCalledWith("m3");

	await fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
	expect(jump).toHaveBeenLastCalledWith("m5");
});

it("reports no matches and disables stepping", async () => {
	const { jump, field } = await openSearch();
	await fireEvent.input(field, { target: { value: "lunch" } });
	expect(await screen.findByText("No matches")).toBeTruthy();
	expect(
		screen.getByRole<HTMLButtonElement>("button", { name: "Older match" })
			.disabled,
	).toBe(true);
	expect(jump).not.toHaveBeenCalled();
});

it("closes on Escape and returns to the search button", async () => {
	const { field } = await openSearch();
	await fireEvent.keyDown(field, { key: "Escape" });
	expect(screen.queryByRole("searchbox")).toBeNull();
	expect(screen.getByRole("button", { name: "Search messages" })).toBeTruthy();
});
