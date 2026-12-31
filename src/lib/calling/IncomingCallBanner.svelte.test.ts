// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";

import {
	clearIncomingCall,
	incomingCall,
	presentIncomingCall,
} from "./incoming-call.svelte.ts";
import IncomingCallBanner from "./IncomingCallBanner.svelte";

vi.mock("./native-call.ts", () => ({
	reportNativeIncomingCall: vi.fn().mockResolvedValue(true),
	takeNativeCallAction: vi.fn().mockResolvedValue(null),
	endNativeCall: vi.fn().mockResolvedValue(undefined),
}));

afterEach(() => {
	cleanup();
	clearIncomingCall();
});

it("shows an incoming call and declines it", async () => {
	presentIncomingCall({
		id: "11111111-1111-1111-1111-111111111111",
		handle: "Alex",
		video: false,
	});
	render(IncomingCallBanner);
	expect(
		screen.getByRole("alertdialog", { name: "Incoming call" }),
	).toBeTruthy();
	expect(screen.getByText("Alex")).toBeTruthy();
	await fireEvent.click(screen.getByRole("button", { name: "Decline" }));
	expect(incomingCall()).toBeNull();
});

it("answers an incoming call from the banner", async () => {
	presentIncomingCall({
		id: "22222222-2222-2222-2222-222222222222",
		handle: "Alex",
		video: true,
	});
	render(IncomingCallBanner);
	await fireEvent.click(screen.getByRole("button", { name: "Answer" }));
	expect(incomingCall()).toBeNull();
});
