import { expect, it } from "vitest";

it("uses the DOM's Storage and its separate browser stores", () => {
	const dom = (
		globalThis as typeof globalThis & { jsdom?: { window: Window } }
	).jsdom;
	expect(dom).toBeDefined();
	expect(localStorage).toBe(dom?.window.localStorage);
	expect(sessionStorage).toBe(dom?.window.sessionStorage);
	expect(localStorage).toBeInstanceOf(Storage);
	expect(sessionStorage).toBeInstanceOf(Storage);
	localStorage.setItem(
		"nightgilt-storage-fixture",
		"persistent in the document",
	);
	expect(sessionStorage.getItem("nightgilt-storage-fixture")).toBeNull();
	localStorage.removeItem("nightgilt-storage-fixture");
});
