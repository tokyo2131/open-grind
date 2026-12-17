import {
	accountEpoch,
	isAccountEpochCurrent,
	registerAccountCache,
} from "#lib/api/account-caches.ts";
import { isWithin } from "#lib/util/pathname.ts";
import type { DockTab } from "#lib/components/shared/dock-section.ts";

/**
 * Each primary tab keeps its own navigation stack, the way a UIKit tab bar
 * keeps one navigation controller per tab: leave Browse on a profile, look at
 * Inbox, come back to Browse and the profile is still there, with Browse's
 * grid behind it for Back.
 *
 * The stack is a list of in-app hrefs, outermost first. It is rebuilt from
 * the navigations the dock sees: a push appends, a pop (an href already on
 * the stack) truncates, a tab root resets it.
 */
const MAX_DEPTH = 4;

/**
 * Screens that must never be reopened without the user asking for them:
 * the PIN, password and e-mail editors, and half-finished creation flows.
 * A stack is cut back to the screen before them.
 */
const NEVER_RESTORED = [
	"/settings/app/pin",
	"/settings/account/password",
	"/settings/account/email",
	"/settings/albums/new",
];

const stacks = new Map<DockTab, string[]>();

function pathOf(href: string): string {
	const end = href.search(/[?#]/);
	return end < 0 ? href : href.slice(0, end);
}

function restorable(href: string): boolean {
	const path = pathOf(href);
	return !NEVER_RESTORED.some((root) => isWithin({ pathname: path, root }));
}

export function recordTabVisit({
	tab,
	href,
	roots,
}: {
	tab: DockTab;
	href: string;
	/** The tab's top-level screens (Activity has two, Right Now and Interest). */
	roots: readonly string[];
}): void {
	const path = pathOf(href);
	if (roots.includes(path)) {
		stacks.set(tab, [href]);
		return;
	}
	const stack = stacks.get(tab) ?? [];
	const existing = stack.findIndex((entry) => pathOf(entry) === path);
	if (existing >= 0) {
		stack.splice(existing, stack.length - existing, href);
	} else {
		stack.push(href);
		if (stack.length > MAX_DEPTH) {
			// Keep the known tab root (with its original query) behind the
			// recent screens, so Back does not land in the previous tab.
			const first = stack[0];
			const keepRoot =
				first !== undefined && roots.includes(pathOf(first));
			stack.splice(keepRoot ? 1 : 0, stack.length - MAX_DEPTH);
		}
	}
	stacks.set(tab, stack);
}

/**
 * The hrefs to walk, outermost first, to put a tab back where it was left,
 * or null when the tab should simply open at `home`.
 */
export function tabRestorePlan({
	tab,
	home,
}: {
	tab: DockTab;
	home: string;
}): string[] | null {
	const stack = stacks.get(tab);
	if (!stack || stack.length === 0) return null;
	const cut = stack.findIndex((href) => !restorable(href));
	const plan = cut < 0 ? [...stack] : stack.slice(0, cut);
	if (plan.length === 0) return null;
	if (plan.length === 1 && plan[0] === home) return null;
	return plan;
}

/** Reset the current account’s navigation memory. */
export function resetTabStacks(): void {
	stacks.clear();
}
registerAccountCache({ reset: resetTabStacks });

/**
 * Walks `plan` with one history entry per screen, so Back from the restored
 * screen pops within the tab instead of jumping to the tab the user came from.
 * Stops if the user navigates somewhere else part-way.
 */
export async function replayTabStack({
	plan,
	go,
	current,
}: {
	plan: readonly string[];
	go: (href: string) => Promise<void>;
	current: () => string;
}): Promise<void> {
	const epoch = accountEpoch();
	let expected: string | null = null;
	for (const href of plan) {
		if (!isAccountEpochCurrent(epoch)) return;
		if (expected !== null && current() !== expected) return;
		await go(href);
		expected = href;
	}
}
