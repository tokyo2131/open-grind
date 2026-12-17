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
	await fireEvent.click(
		screen.getByRole("button", { name: "Search messages" }),
	);
	const field = screen.getByRole("searchbox", {
		name: "Search this conversation",
	});
	return { jump, field };
}

it("jumps to the newest Text match and steps through older and newer matches", async () => {
	const { jump, field } = await openSearch();
	expect(document.activeElement).toBe(field);
	await fireEvent.input(field, { target: { value: "dinner" } });
	await vi.waitFor(() =>
		expect(jump).toHaveBeenLastCalledWith("m5", {
			focus: false,
			signal: expect.any(AbortSignal),
		}),
	);
	expect(screen.getByText("1 of 3")).toBeTruthy();

	await fireEvent.click(screen.getByRole("button", { name: "Older match" }));
	expect(jump).toHaveBeenLastCalledWith("m3", {
		focus: false,
		signal: expect.any(AbortSignal),
	});
	expect(screen.getByText("2 of 3")).toBeTruthy();

	await fireEvent.keyDown(field, { key: "Enter" });
	expect(jump).toHaveBeenLastCalledWith("m1", {
		focus: false,
		signal: expect.any(AbortSignal),
	});

	await fireEvent.click(screen.getByRole("button", { name: "Newer match" }));
	expect(jump).toHaveBeenLastCalledWith("m3", {
		focus: false,
		signal: expect.any(AbortSignal),
	});

	await fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
	expect(jump).toHaveBeenLastCalledWith("m5", {
		focus: false,
		signal: expect.any(AbortSignal),
	});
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
	expect(document.activeElement).toBe(
		screen.getByRole("button", { name: "Search messages" }),
	);
});

it("starts a new query at the newest match and cancels the previous jump", async () => {
	const { jump, field } = await openSearch();
	await fireEvent.input(field, { target: { value: "dinner" } });
	await fireEvent.click(screen.getByRole("button", { name: "Older match" }));
	const oldJump = jump.mock.lastCall?.[1] as
		| { signal?: AbortSignal }
		| undefined;
	await fireEvent.input(field, { target: { value: "din" } });
	expect(oldJump?.signal?.aborted).toBe(true);
	expect(jump).toHaveBeenLastCalledWith("m5", {
		focus: false,
		signal: expect.any(AbortSignal),
	});
});

it("loads one older page only when the search action is explicitly pressed", async () => {
	const jump = vi.fn().mockResolvedValue(true);
	const loading = Promise.withResolvers<boolean>();
	const loadEarlier = vi.fn(() => loading.promise);
	const { rerender } = render(ConversationHistorySearch, {
		props: { messages, jump, hasEarlier: true, loadEarlier },
	});
	await fireEvent.click(
		screen.getByRole("button", { name: "Search messages" }),
	);
	const field = screen.getByRole("searchbox");
	await fireEvent.input(field, { target: { value: "supper" } });
	expect(loadEarlier).not.toHaveBeenCalled();
	await fireEvent.keyDown(field, { key: "Enter" });
	expect(loadEarlier).not.toHaveBeenCalled();

	const next = screen.getByRole("button", { name: "Search one older page" });
	await fireEvent.click(next);
	await fireEvent.click(next);
	expect(loadEarlier).toHaveBeenCalledExactlyOnceWith();
	await rerender({ messages: [...messages, text("old", "Supper at seven")] });
	loading.resolve(true);
	await vi.waitFor(() =>
		expect(jump).toHaveBeenLastCalledWith("old", {
			focus: false,
			signal: expect.any(AbortSignal),
		}),
	);
	expect(await screen.findByText("1 of 1")).toBeTruthy();
});

it("keeps the existing result and allows a retry after the page fails", async () => {
	const jump = vi.fn().mockResolvedValue(true);
	const loadEarlier = vi.fn().mockResolvedValue(false);
	render(ConversationHistorySearch, {
		props: { messages, jump, hasEarlier: true, loadEarlier },
	});
	await fireEvent.click(
		screen.getByRole("button", { name: "Search messages" }),
	);
	await fireEvent.input(screen.getByRole("searchbox"), {
		target: { value: "what about dinner" },
	});
	const next = screen.getByRole("button", { name: "Search one older page" });
	await fireEvent.click(next);
	expect(
		await screen.findByText("Couldn’t load older messages. Try again."),
	).toBeTruthy();
	expect(jump).toHaveBeenCalledOnce();
	await fireEvent.click(next);
	expect(loadEarlier).toHaveBeenCalledTimes(2);
});
