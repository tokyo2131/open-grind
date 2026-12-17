import { currentPlatform } from "#lib/platform/os.ts";
import { remeasureScreenChrome } from "#lib/util/screen-chrome.svelte.ts";

const SHRUNK_PAGE_ROOT_ATTRIBUTE = "data-keyboard-shrinks-page";

let keyboardOpen = $state(false);
let pageFollowsKeyboard = $state(false);

export function noteSoftKeyboardOpen(open: boolean): void {
	keyboardOpen = open;
}

export function notePageFollowsSoftKeyboard(follows: boolean): void {
	pageFollowsKeyboard = follows;
}

export function softKeyboardShrinksPage(): boolean {
	switch (currentPlatform()) {
		case "android":
			return keyboardOpen;
		case "ios":
			return keyboardOpen && !pageFollowsKeyboard;
		case "linux":
		case "macos":
		case "windows":
			return false;
	}
}

export function applySoftKeyboardLayout(): void {
	const shrinks = softKeyboardShrinksPage();
	const root = document.documentElement;
	if (root.hasAttribute(SHRUNK_PAGE_ROOT_ATTRIBUTE) === shrinks) return;
	root.toggleAttribute(SHRUNK_PAGE_ROOT_ATTRIBUTE, shrinks);
	if (!shrinks) settleDocumentScroll();
	remeasureScreenChrome();
}

// Screens scroll inside their own containers; the document itself never
// should. WebKit still scrolls it to reveal a focused field while the keyboard
// is up and can leave it there once the keyboard is gone, shifting the whole
// app (header and dock included) up by that much. Put it back on close.
function settleDocumentScroll(): void {
	if (currentPlatform() !== "ios") return;
	const scroller = document.scrollingElement ?? document.documentElement;
	if (scroller && scroller.scrollTop !== 0) scroller.scrollTop = 0;
}
