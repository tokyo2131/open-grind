import { createSubscriber } from "svelte/reactivity";

import type { TextScaleTier } from "#lib/platform/system-text-size.ts";

const TIERS: readonly TextScaleTier[] = ["default", "large", "accessibility"];

function read(): TextScaleTier {
	if (typeof document === "undefined") return "default";
	const tier = document.documentElement.dataset.textScaleTier;
	return TIERS.includes(tier as TextScaleTier)
		? (tier as TextScaleTier)
		: "default";
}

const subscribe = createSubscriber((update) => {
	if (typeof MutationObserver === "undefined") return;
	const observer = new MutationObserver(update);
	observer.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ["data-text-scale-tier"],
	});
	return () => observer.disconnect();
});

/** The current Dynamic Type tier, reactive inside effects and templates. */
export function textScaleTierNow(): TextScaleTier {
	subscribe();
	return read();
}

/**
 * Tab labels follow iOS: at the accessibility text sizes the dock keeps
 * icons only (each tab still carries its name as `aria-label`, so
 * VoiceOver and Voice Control are unchanged) instead of wrapping four
 * labels into a dock that would grow over the content.
 */
export function navLabelMode(tier: TextScaleTier): "stacked" | "icon" {
	return tier === "accessibility" ? "icon" : "stacked";
}
