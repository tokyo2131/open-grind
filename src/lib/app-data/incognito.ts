import { writable } from "svelte/store";
import { browser } from "$app/environment";

const INC_KEY = "nightgilt:incognito";

function getInitialIncognito(): boolean {
	if (!browser) return false;
	return localStorage.getItem(INC_KEY) === "true";
}

export const incognitoMode = writable<boolean>(getInitialIncognito());

if (browser) {
	incognitoMode.subscribe((value) => {
		localStorage.setItem(INC_KEY, String(value));
		if (value) {
			document.documentElement.setAttribute("data-incognito", "true");
		} else {
			document.documentElement.removeAttribute("data-incognito");
		}
	});
}
