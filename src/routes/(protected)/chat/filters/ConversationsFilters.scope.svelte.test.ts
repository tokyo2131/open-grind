// @vitest-environment jsdom

import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import { ConversationFilters } from "#lib/chat/conversation-filters.svelte.ts";
import ConversationsFilters from "./ConversationsFilters.svelte";

vi.mock("#lib/app-data/preferences.svelte.ts", () => ({
	preferencesSnapshot: () => ({ units: "metric" }),
}));

const chip = (name: string) => screen.getByRole("button", { name });
const sheet = () => screen.queryByRole("dialog");
async function open(name: string) {
	const trigger = chip(name);
	trigger.focus();
	await fireEvent.click(trigger);
	await screen.findByRole("dialog");
	return trigger;
}
function setup() {
	const onchange = vi.fn();
	const filters = new ConversationFilters();
	const view = render(ConversationsFilters, {
		props: { inline: true, filters, onchange },
	});
	return { onchange, filters, view };
}
afterEach(cleanup);

it.each(["inert", "locked"] as const)(
	"discards an open distance draft when Inbox becomes %s",
	async (flag) => {
		const { onchange, view } = setup();
		await open("Distance");
		await fireEvent.keyDown(screen.getByRole("slider"), {
			key: "ArrowRight",
		});
		await view.rerender({ [flag]: true });
		await waitFor(() => expect(sheet()).toBeNull());
		expect(onchange).not.toHaveBeenCalled();
		await view.rerender({ [flag]: false });
		await open("Distance");
		expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe(
			"false",
		);
	},
);

it("cannot apply a position draft belonging to a replaced filter owner", async () => {
	const { onchange, view } = setup();
	await open("Position");
	const replacement = new ConversationFilters();
	const applyReplacement = vi.fn();
	await view.rerender({ filters: replacement, onchange: applyReplacement });
	await waitFor(() => expect(sheet()).toBeNull());
	expect(onchange).not.toHaveBeenCalled();
	expect(applyReplacement).not.toHaveBeenCalled();
});

it("discards an open filter when the account changes", async () => {
	const { onchange } = setup();
	await open("Position");
	clearAccountCaches();
	await tick();
	await waitFor(() => expect(sheet()).toBeNull());
	expect(onchange).not.toHaveBeenCalled();
});

it("applies an active draft and returns focus to the exact chip", async () => {
	const { onchange } = setup();
	const trigger = await open("Distance");
	await fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
	await fireEvent.click(chip("Apply"));
	await waitFor(() => expect(sheet()).toBeNull());
	expect(onchange).toHaveBeenCalledExactlyOnceWith({
		distanceMetres: 20_000,
	});
	await waitFor(() => expect(document.activeElement).toBe(trigger));
});
