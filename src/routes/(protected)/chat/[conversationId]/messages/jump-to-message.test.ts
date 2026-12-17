// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

import { JUMP_MAX_PAGES, jumpToMessage } from "./jump-to-message";

function row(messageId: string): HTMLElement {
	const outer = document.createElement("div");
	outer.dataset.messageId = messageId;
	const article = document.createElement("div");
	article.setAttribute("role", "article");
	article.textContent = messageId;
	outer.append(article);
	return outer;
}

/** A conversation whose history arrives one page (one message) at a time. */
function pagedHistory({
	root,
	pages,
	failAt,
}: {
	root: HTMLElement;
	pages: string[];
	failAt?: number;
}) {
	let served = 0;
	const source = {
		pageKey: pages.length > 0 ? "p0" : (null as string | null),
		loadMore: vi.fn(async () => {
			if (served === failAt) return; // a failed load keeps its key
			root.prepend(row(pages[served]!));
			served++;
			source.pageKey = served < pages.length ? `p${served}` : null;
		}),
	};
	return source;
}

function scrollSpy() {
	const calls: Element[] = [];
	Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
		calls.push(this);
	});
	return calls;
}

afterEach(() => {
	document.body.innerHTML = "";
});

describe("jumpToMessage", () => {
	it("scrolls to and focuses a message already on screen without loading", async () => {
		const root = document.createElement("div");
		root.append(row("m1"), row("m2"));
		document.body.append(root);
		const scrolled = scrollSpy();
		const source = pagedHistory({ root, pages: ["old"] });

		await expect(
			jumpToMessage({ messageId: "m1", root, source, settle: async () => {} }),
		).resolves.toBe(true);

		const target = root.querySelector('[data-message-id="m1"]')!;
		expect(source.loadMore).not.toHaveBeenCalled();
		expect(scrolled).toEqual([target]);
		expect(document.activeElement).toBe(target.querySelector('[role="article"]'));
	});

	it("loads older pages until the quoted message appears", async () => {
		const root = document.createElement("div");
		root.append(row("m9"));
		document.body.append(root);
		const scrolled = scrollSpy();
		const source = pagedHistory({ root, pages: ["m8", "m7", "m6"] });

		await expect(
			jumpToMessage({ messageId: "m7", root, source, settle: async () => {} }),
		).resolves.toBe(true);

		expect(source.loadMore).toHaveBeenCalledTimes(2);
		const target = root.querySelector('[data-message-id="m7"]')!;
		expect(scrolled).toEqual([target]);
		expect(target.contains(document.activeElement)).toBe(true);
	});

	it(`gives up after ${JUMP_MAX_PAGES} older pages`, async () => {
		const root = document.createElement("div");
		document.body.append(root);
		const scrolled = scrollSpy();
		const pages = Array.from({ length: 10 }, (_, i) => `old${i}`);
		const source = pagedHistory({ root, pages });

		await expect(
			jumpToMessage({ messageId: "old7", root, source, settle: async () => {} }),
		).resolves.toBe(false);

		expect(source.loadMore).toHaveBeenCalledTimes(JUMP_MAX_PAGES);
		expect(scrolled).toEqual([]);
	});

	it("stops at the start of the history", async () => {
		const root = document.createElement("div");
		document.body.append(root);
		scrollSpy();
		const source = pagedHistory({ root, pages: ["a", "b"] });

		await expect(
			jumpToMessage({ messageId: "gone", root, source, settle: async () => {} }),
		).resolves.toBe(false);
		expect(source.loadMore).toHaveBeenCalledTimes(2);
	});

	it("does not keep retrying a page that failed to load", async () => {
		const root = document.createElement("div");
		document.body.append(root);
		scrollSpy();
		const source = pagedHistory({ root, pages: ["a", "b", "c"], failAt: 1 });

		await expect(
			jumpToMessage({ messageId: "c", root, source, settle: async () => {} }),
		).resolves.toBe(false);
		expect(source.loadMore).toHaveBeenCalledTimes(2);
	});
});
