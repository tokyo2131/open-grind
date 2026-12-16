export const DOCK_TABS = ["browse", "activity", "inbox", "you"] as const;
export type DockTab = (typeof DOCK_TABS)[number];

const NAVBAR = "/(protected)/(navbar)";

/**
 * The primary tab a route belongs to, or null for a route that is shared by
 * several tabs (a profile can be opened from Browse, Activity or Inbox).
 * Nested screens belong to their tab, so a settings subpage keeps You lit.
 */
export function dockTabForRoute(routeId: string | null | undefined): DockTab | null {
	const route = routeId ?? "";
	if (route === `${NAVBAR}/(root)`) return "browse";
	if (
		route === `${NAVBAR}/right-now` ||
		route === `${NAVBAR}/interest` ||
		route.startsWith(`${NAVBAR}/interest/`)
	)
		return "activity";
	if (route === "/(protected)/chat" || route.startsWith("/(protected)/chat/"))
		return "inbox";
	if (route === `${NAVBAR}/settings` || route.startsWith(`${NAVBAR}/settings/`))
		return "you";
	return null;
}

let lastSection: DockTab = "browse";

/**
 * The section the dock should mark as current. A shared route (a profile)
 * keeps the tab it was opened from instead of leaving the dock with no
 * selected tab, which would also make the native dock fall back to HTML.
 */
export function dockSectionForRoute(routeId: string | null | undefined): DockTab {
	const tab = dockTabForRoute(routeId);
	if (tab) lastSection = tab;
	return lastSection;
}

/** Test hook. */
export function resetDockSection(): void {
	lastSection = "browse";
}

/**
 * Whether a navigation moves between two primary tabs (from any screen of one
 * tab to any screen of another), which iOS presents as a tab switch rather
 * than a push or pop.
 */
export function isTabSwitch(
	fromRouteId: string | null | undefined,
	toRouteId: string | null | undefined,
): boolean {
	const from = dockTabForRoute(fromRouteId);
	const to = dockTabForRoute(toRouteId);
	return from !== null && to !== null && from !== to;
}
