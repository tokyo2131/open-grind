import { afterEach, describe, expect, it, vi } from "vitest";

import { clearAccountCaches } from "#lib/api/account-caches.ts";
import {
	recordTabVisit,
	replayTabStack,
	resetTabStacks,
	tabRestorePlan,
} from "./tab-stacks";

const YOU = ["/settings"];
const ACTIVITY = ["/right-now", "/interest/taps", "/interest/views"];

afterEach(() => resetTabStacks());

describe("tab stacks", () => {
	it("has nothing to restore for a tab that was never left deep", () => {
		expect(tabRestorePlan({ tab: "you", home: "/settings" })).toBeNull();
		recordTabVisit({ tab: "you", href: "/settings", roots: YOU });
		expect(tabRestorePlan({ tab: "you", home: "/settings" })).toBeNull();
	});

	it("restores a nested settings screen with its parents behind it", () => {
		recordTabVisit({ tab: "you", href: "/settings", roots: YOU });
		recordTabVisit({ tab: "you", href: "/settings/app", roots: YOU });
		recordTabVisit({
			tab: "you",
			href: "/settings/app/display",
			roots: YOU,
		});
		expect(tabRestorePlan({ tab: "you", home: "/settings" })).toEqual([
			"/settings",
			"/settings/app",
			"/settings/app/display",
		]);
	});

	it("pops the stack when the user goes back to an earlier screen", () => {
		for (const href of [
			"/settings",
			"/settings/app",
			"/settings/app/display",
			"/settings/app",
		])
			recordTabVisit({ tab: "you", href, roots: YOU });
		expect(tabRestorePlan({ tab: "you", home: "/settings" })).toEqual([
			"/settings",
			"/settings/app",
		]);
	});

	it("keeps each tab's stack independent", () => {
		recordTabVisit({ tab: "browse", href: "/", roots: ["/"] });
		recordTabVisit({ tab: "browse", href: "/profile/7", roots: ["/"] });
		recordTabVisit({ tab: "inbox", href: "/chat", roots: ["/chat"] });
		recordTabVisit({ tab: "inbox", href: "/chat/1:2", roots: ["/chat"] });
		expect(tabRestorePlan({ tab: "browse", home: "/" })).toEqual([
			"/",
			"/profile/7",
		]);
		expect(tabRestorePlan({ tab: "inbox", home: "/chat" })).toEqual([
			"/chat",
			"/chat/1:2",
		]);
	});

	it("does not restore another account’s saved conversation", () => {
		recordTabVisit({ tab: "inbox", href: "/chat", roots: ["/chat"] });
		recordTabVisit({ tab: "inbox", href: "/chat/1:2", roots: ["/chat"] });
		clearAccountCaches();

		expect(tabRestorePlan({ tab: "inbox", home: "/chat" })).toBeNull();
	});

	it("returns Activity to the section it was left on", () => {
		recordTabVisit({
			tab: "activity",
			href: "/right-now",
			roots: ACTIVITY,
		});
		recordTabVisit({
			tab: "activity",
			href: "/interest/views",
			roots: ACTIVITY,
		});
		expect(tabRestorePlan({ tab: "activity", home: "/right-now" })).toEqual(
			["/interest/views"],
		);
	});

	it("never reopens the PIN, password or e-mail editors on its own", () => {
		for (const href of ["/settings", "/settings/app", "/settings/app/pin"])
			recordTabVisit({ tab: "you", href, roots: YOU });
		expect(tabRestorePlan({ tab: "you", home: "/settings" })).toEqual([
			"/settings",
			"/settings/app",
		]);
		resetTabStacks();
		for (const href of [
			"/settings",
			"/settings/account",
			"/settings/account/password",
		])
			recordTabVisit({ tab: "you", href, roots: YOU });
		expect(tabRestorePlan({ tab: "you", home: "/settings" })).toEqual([
			"/settings",
			"/settings/account",
		]);
	});

	it("keeps the tab root behind recent pages when its history exceeds the replay cap", () => {
		recordTabVisit({ tab: "browse", href: "/?sort=online", roots: ["/"] });
		for (let id = 1; id <= 6; id++)
			recordTabVisit({
				tab: "browse",
				href: `/profile/${id}`,
				roots: ["/"],
			});

		expect(tabRestorePlan({ tab: "browse", home: "/" })).toEqual([
			"/?sort=online",
			"/profile/4",
			"/profile/5",
			"/profile/6",
		]);
	});

	it("bounds the depth it replays", () => {
		recordTabVisit({ tab: "browse", href: "/", roots: ["/"] });
		for (let id = 1; id <= 6; id++)
			recordTabVisit({
				tab: "browse",
				href: `/profile/${id}`,
				roots: ["/"],
			});
		expect(tabRestorePlan({ tab: "browse", home: "/" })).toHaveLength(4);
	});
});

describe("replayTabStack", () => {
	it("pushes one history entry per screen, outermost first", async () => {
		let at = "/chat";
		const go = vi.fn((href: string) => {
			at = href;
			return Promise.resolve();
		});
		await replayTabStack({
			plan: ["/settings", "/settings/app"],
			go,
			current: () => at,
		});
		expect(go.mock.calls.map(([href]) => href)).toEqual([
			"/settings",
			"/settings/app",
		]);
	});

	it("does not replay a private destination after the account changes mid-navigation", async () => {
		let at = "/";
		const go = vi.fn((href: string) => {
			at = href;
			clearAccountCaches();
			return Promise.resolve();
		});
		await replayTabStack({
			plan: ["/chat", "/chat/1:2"],
			go,
			current: () => at,
		});
		expect(go.mock.calls.map(([href]) => href)).toEqual(["/chat"]);
	});

	it("stops when the user navigates elsewhere part-way", async () => {
		let at = "/chat";
		const go = vi.fn((href: string) => {
			at = href === "/settings" ? "/somewhere-else" : href;
			return Promise.resolve();
		});
		await replayTabStack({
			plan: ["/settings", "/settings/app"],
			go,
			current: () => at,
		});
		expect(go).toHaveBeenCalledTimes(1);
	});
});
