// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("#lib/chat/reply-rules.svelte.ts", () => ({
	replyRulesFor: (owner: number) =>
		owner === 123
			? [
					{
						id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
						pattern: "hello",
						reply: "Hi!",
						enabled: true,
					},
				]
			: [],
}));
import ReplyRuleSuggestion from "./ReplyRuleSuggestion.svelte";
afterEach(cleanup);
it("offers a draft without sending it or exposing another account's rules", async () => {
	const insert = vi.fn();
	const newest = {
		senderId: 7,
		status: "sent",
		type: "Text",
		body: { text: "Hello there" },
		unsent: false,
	};
	const { rerender } = render(ReplyRuleSuggestion, {
		props: { owner: 123, newest, oninsert: insert },
	});
	const button = screen.getByRole("button", {
		name: "Use suggested reply: Hi!",
	});
	expect(insert).not.toHaveBeenCalled();
	await fireEvent.click(button);
	expect(insert).toHaveBeenCalledExactlyOnceWith("Hi!");
	await rerender({ owner: 124, newest, oninsert: insert });
	expect(screen.queryByRole("button")).toBeNull();
});
