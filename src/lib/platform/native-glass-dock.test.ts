import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { effectiveAppearance } from "#lib/theme/appearance-mode.ts";
import {
	colorsOf,
	DEFAULT_APPEARANCE,
	themeTokens,
} from "#lib/theme/appearance.ts";
import {
	nativeDockPayload,
	startNativeGlassDock,
} from "./native-glass-dock.ts";

const marker = "data-native-painted";
let dock: HTMLDivElement;
let enabled: boolean;
let stop: (() => void) | undefined;
let confirmShow: (visible: boolean) => void;
let confirmHide: (visible: boolean) => void;
let showStarted: boolean;
let hideStarted: boolean;
let fallbackAtShow: boolean;

beforeEach(() => {
	enabled = true;
	showStarted = false;
	hideStarted = false;
	fallbackAtShow = false;
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
	dock = document.createElement("div");
	const bounds = (x: number, width: number) =>
		({
			x,
			width,
			y: 600,
			height: 56,
			left: x,
			right: x + width,
			top: 600,
			bottom: 656,
		}) as DOMRect;
	dock.getBoundingClientRect = () => bounds(30, 360);
	const tabs = Array.from({ length: 4 }, (_, index) => {
		const a = document.createElement("a");
		a.dataset.dockTab = ["browse", "activity", "inbox", "you"][index]!;
		a.dataset.active = String(index === 0);
		a.textContent = ["Browse", "Activity", "Inbox", "You"][index]!;
		a.getBoundingClientRect = () => bounds(30 + index * 90, 90);
		dock.append(a);
		return a;
	});
	document.body.append(dock);
	const originalHit = Object.getOwnPropertyDescriptor(
		document,
		"elementFromPoint",
	);
	Object.defineProperty(document, "elementFromPoint", {
		configurable: true,
		value: (x: number) => tabs[Math.floor((x - 30) / 90)] ?? null,
	});
	restoreHit = () => {
		if (originalHit)
			Object.defineProperty(document, "elementFromPoint", originalHit);
		else Reflect.deleteProperty(document, "elementFromPoint");
	};
	const showing = new Promise<boolean>((resolve) => {
		confirmShow = resolve;
	});
	const hiding = new Promise<boolean>((resolve) => {
		confirmHide = resolve;
	});
	invoke.mockImplementation((command, args) => {
		if (command === "app_lock_status")
			return Promise.resolve({ enabled: false });
		if (
			typeof args.payload?.hideToken === "string" ||
			args.payload === null
		) {
			hideStarted = true;
			return hiding;
		}
		showStarted = true;
		fallbackAtShow = !dock.hasAttribute(marker);
		return showing;
	});
	stop = startNativeGlassDock(
		dock,
		() => DEFAULT_APPEARANCE,
		() => enabled,
	);
});

let restoreHit: () => void;
afterEach(async () => {
	stop?.();
	confirmShow(false);
	confirmHide(false);
	await new Promise((resolve) => setTimeout(resolve, 0));
	dock.remove();
	restoreHit();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	invoke.mockReset();
});

function paintTokens(): string[] {
	return invoke.mock.calls
		.filter(
			([command, args]) =>
				command === "set_native_glass_dock" &&
				args?.payload?.paintToken,
		)
		.map(([, args]) => args.payload.paintToken);
}

function foreground(): void {
	const visibility = vi.spyOn(document, "visibilityState", "get");
	for (const state of ["hidden", "visible"] as const) {
		visibility.mockReturnValue(state);
		document.dispatchEvent(new Event("visibilitychange"));
	}
}

describe("native dock paint handoff", () => {
	it("suppresses the web dock before UIKit can draw but before its reply arrives", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		expect(fallbackAtShow).toBe(false);
		expect(dock.hasAttribute(marker)).toBe(true);
	});

	it("restores the usable web dock if a native paint reply stalls", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		expect(dock.hasAttribute(marker)).toBe(true);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(false), {
			timeout: 2600,
		});
	});

	it("recovers once after a stalled paint on foreground with a fresh ownership token", async () => {
		await vi.waitFor(() => expect(paintTokens()).toHaveLength(1));
		const first = paintTokens()[0];
		const base = invoke.getMockImplementation()!;
		invoke.mockImplementation((command, args) =>
			args?.payload?.paintToken
				? Promise.resolve(true)
				: base(command, args),
		);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(false), {
			timeout: 2600,
		});
		window.dispatchEvent(new Event("resize"));
		expect(paintTokens()).toEqual([first]);

		foreground();
		await vi.waitFor(() => expect(paintTokens().length).toBeGreaterThan(1));
		const next = dock.getAttribute(marker);
		expect(next).toBeTruthy();
		expect(next).not.toBe(first);
		expect(
			invoke.mock.calls.filter(
				([command]) => command === "app_lock_status",
			),
		).toHaveLength(2);

		confirmShow(false);
		await Promise.resolve();
		expect(dock.getAttribute(marker)).toBe(next);
	});

	it("recovers after a stalled hide without letting its late reply clear the new dock", async () => {
		await vi.waitFor(() => expect(paintTokens()).toHaveLength(1));
		const first = paintTokens()[0];
		confirmShow(true);
		await Promise.resolve();
		enabled = false;
		window.dispatchEvent(new Event("resize"));
		await vi.waitFor(() => expect(hideStarted).toBe(true));
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(false), {
			timeout: 2600,
		});

		enabled = true;
		window.dispatchEvent(new Event("resize"));
		expect(paintTokens()).toEqual([first]);
		foreground();
		await vi.waitFor(() => expect(paintTokens().length).toBeGreaterThan(1));
		const next = dock.getAttribute(marker);
		expect(next).toBeTruthy();
		expect(next).not.toBe(first);

		confirmHide(false);
		await Promise.resolve();
		expect(dock.getAttribute(marker)).toBe(next);
	});

	it("requires a fresh unlocked verdict for recovery and does not retry a refused one", async () => {
		await vi.waitFor(() => expect(paintTokens()).toHaveLength(1));
		const base = invoke.getMockImplementation()!;
		invoke.mockImplementation((command, args) =>
			command === "app_lock_status"
				? Promise.resolve({ enabled: true })
				: base(command, args),
		);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(false), {
			timeout: 2600,
		});

		foreground();
		await vi.waitFor(() =>
			expect(
				invoke.mock.calls.filter(
					([command]) => command === "app_lock_status",
				),
			).toHaveLength(2),
		);
		foreground();
		expect(paintTokens()).toHaveLength(1);
		expect(dock.hasAttribute(marker)).toBe(false);
		expect(
			invoke.mock.calls.filter(
				([command]) => command === "app_lock_status",
			),
		).toHaveLength(2);
	});

	it("does not let a normal heartbeat cancel an eligible foreground recheck", async () => {
		await vi.waitFor(() => expect(paintTokens()).toHaveLength(1));
		const verdict = Promise.withResolvers<{ enabled: boolean }>();
		const base = invoke.getMockImplementation()!;
		invoke.mockImplementation((command, args) =>
			command === "app_lock_status"
				? verdict.promise
				: args?.payload?.paintToken
					? Promise.resolve(true)
					: base(command, args),
		);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(false), {
			timeout: 2600,
		});
		foreground();
		window.dispatchEvent(new Event("resize"));
		expect(dock.hasAttribute(marker)).toBe(false);
		verdict.resolve({ enabled: false });
		await vi.waitFor(() => expect(paintTokens().length).toBeGreaterThan(1));
	});

	it("does not restore native glass if the lock appears during foreground verification", async () => {
		await vi.waitFor(() => expect(paintTokens()).toHaveLength(1));
		const verdict = Promise.withResolvers<{ enabled: boolean }>();
		const base = invoke.getMockImplementation()!;
		invoke.mockImplementation((command, args) =>
			command === "app_lock_status"
				? verdict.promise
				: base(command, args),
		);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(false), {
			timeout: 2600,
		});
		foreground();
		const lock = document.createElement("div");
		lock.dataset.slot = "app-lock";
		document.body.append(lock);
		try {
			verdict.resolve({ enabled: false });
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(dock.hasAttribute(marker)).toBe(false);
			expect(paintTokens()).toHaveLength(1);
		} finally {
			lock.remove();
		}
	});

	it("does not restore the web dock until the asynchronous native hide completes", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		confirmShow(true);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(true));
		await Promise.resolve();
		enabled = false;
		window.dispatchEvent(new Event("resize"));
		await vi.waitFor(() => expect(hideStarted).toBe(true));
		expect(dock.hasAttribute(marker)).toBe(true);
		confirmHide(false);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(false));
	});

	it("finishes a pending show before hiding that lease after an interruption", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		const owner = dock.getAttribute(marker);
		expect(owner).toBeTruthy();
		enabled = false;
		window.dispatchEvent(new Event("resize"));
		expect(hideStarted).toBe(false);
		expect(dock.getAttribute(marker)).toBe(owner);
		confirmShow(true);
		await vi.waitFor(() => expect(hideStarted).toBe(true));
		expect(dock.getAttribute(marker)).toBe(owner);
		confirmHide(false);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(false));
	});

	it("renews the same native paint claim instead of churning the web handoff", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		const initial = dock.getAttribute(marker);
		confirmShow(true);
		await new Promise((resolve) => setTimeout(resolve, 0));
		window.dispatchEvent(new Event("resize"));
		await vi.waitFor(() => {
			const shows = invoke.mock.calls.filter(
				([command, args]) =>
					command === "set_native_glass_dock" &&
					args?.payload?.paintToken,
			);
			expect(shows.length).toBeGreaterThanOrEqual(2);
			for (const [, args] of shows)
				expect(args?.payload?.paintToken).toBe(initial);
		});
		expect(dock.getAttribute(marker)).toBe(initial);
	});

	it("keeps the same native dock when only the Browse header collapses", async () => {
		const header = document.createElement("header");
		header.dataset.slot = "browse-header";
		document.body.append(header);
		try {
			await vi.waitFor(() => expect(showStarted).toBe(true));
			const owner = dock.getAttribute(marker);
			confirmShow(true);
			await vi.waitFor(() =>
				expect(dock.getAttribute(marker)).toBe(owner),
			);
			header.setAttribute("inert", "");
			window.dispatchEvent(new Event("resize"));
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(hideStarted).toBe(false);
			expect(dock.getAttribute(marker)).toBe(owner);
		} finally {
			header.remove();
		}
	});

	it("restores the web dock if another view blocks the native dock hit targets", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		confirmShow(true);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(true));
		Object.defineProperty(document, "elementFromPoint", {
			configurable: true,
			value: () => document.body,
		});
		window.dispatchEvent(new Event("resize"));
		await vi.waitFor(() => expect(hideStarted).toBe(true));
		confirmHide(false);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(false));
	});

	it("restores the web dock if UIKit declines to paint", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		confirmShow(false);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(false));
	});
});

describe("native dock handoff between NavBar instances", () => {
	function cloneDock(): HTMLDivElement {
		const next = dock.cloneNode(true) as HTMLDivElement;
		next.removeAttribute(marker);
		next.getBoundingClientRect = () => dock.getBoundingClientRect();
		const oldTabs = dock.querySelectorAll("a");
		const tabs = [...next.querySelectorAll("a")];
		tabs.forEach((tab, i) => {
			tab.getBoundingClientRect = () =>
				oldTabs[i]!.getBoundingClientRect();
		});
		Object.defineProperty(document, "elementFromPoint", {
			configurable: true,
			value: (x: number) => tabs[Math.floor((x - 30) / 90)] ?? null,
		});
		return next;
	}

	it("hands the native paint to the next dock instead of hiding and repainting", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		confirmShow(true);
		const owner = dock.getAttribute(marker);
		await new Promise((resolve) => setTimeout(resolve, 0));
		const next = cloneDock();
		stop?.();
		dock.remove();
		document.body.append(next);
		const stopNext = startNativeGlassDock(
			next,
			() => DEFAULT_APPEARANCE,
			() => true,
		);
		try {
			// The web pill stays hidden under the native bar from the first frame.
			expect(next.getAttribute(marker)).toBe(owner);
			expect(dock.hasAttribute(marker)).toBe(false);
			await new Promise((resolve) => setTimeout(resolve, 450));
			expect(hideStarted).toBe(false);
			const shows = invoke.mock.calls.filter(
				([command, args]) =>
					command === "set_native_glass_dock" &&
					args?.payload?.paintToken,
			);
			expect(shows.at(-1)?.[1]?.payload?.paintToken).toBe(owner);
		} finally {
			stopNext();
			next.remove();
			document.body.append(dock);
		}
	});

	it("hides an unclaimed handoff promptly", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		confirmShow(true);
		await new Promise((resolve) => setTimeout(resolve, 0));
		stop?.();
		stop = undefined;
		expect(hideStarted).toBe(false);
		await vi.waitFor(() => expect(hideStarted).toBe(true), {
			timeout: 1000,
		});
	});

	it("restores a still-mounted fallback after an unclaimed handoff hides native glass", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		confirmShow(true);
		await new Promise((resolve) => setTimeout(resolve, 0));
		stop?.();
		stop = undefined;
		expect(dock.hasAttribute(marker)).toBe(true);

		await vi.waitFor(() => expect(hideStarted).toBe(true), {
			timeout: 1000,
		});
		expect(dock.hasAttribute(marker)).toBe(true);
		confirmHide(false);
		await vi.waitFor(() => expect(dock.hasAttribute(marker)).toBe(false));
	});

	it("hides at once when the dock stops because native glass was disabled", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		confirmShow(true);
		await new Promise((resolve) => setTimeout(resolve, 0));
		enabled = false;
		stop?.();
		stop = undefined;
		await vi.waitFor(() => expect(hideStarted).toBe(true), { timeout: 50 });
	});

	it("hides at once when the app lock appears", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		confirmShow(true);
		await new Promise((resolve) => setTimeout(resolve, 0));
		const lock = document.createElement("div");
		lock.dataset.slot = "app-lock";
		document.body.append(lock);
		try {
			stop?.();
			stop = undefined;
			await vi.waitFor(() => expect(hideStarted).toBe(true), {
				timeout: 50,
			});
		} finally {
			lock.remove();
		}
	});

	it("restores the adopted web dock if the lock check reports a lock", async () => {
		await vi.waitFor(() => expect(showStarted).toBe(true));
		confirmShow(true);
		await new Promise((resolve) => setTimeout(resolve, 0));
		const next = cloneDock();
		stop?.();
		stop = undefined;
		dock.remove();
		document.body.append(next);
		const base = invoke.getMockImplementation()!;
		invoke.mockImplementation((command, args) =>
			command === "app_lock_status"
				? Promise.resolve({ enabled: true })
				: base(command, args),
		);
		const stopNext = startNativeGlassDock(
			next,
			() => DEFAULT_APPEARANCE,
			() => true,
		);
		try {
			await vi.waitFor(() => expect(hideStarted).toBe(true));
			confirmHide(false);
			await vi.waitFor(() =>
				expect(next.hasAttribute(marker)).toBe(false),
			);
		} finally {
			stopNext();
			next.remove();
			document.body.append(dock);
		}
	});
});

describe("native dock eligibility", () => {
	it("rejects a covered or leaving stack screen", () => {
		const host = document.createElement("div");
		document.body.append(host);
		host.append(dock);
		try {
			expect(nativeDockPayload(dock, DEFAULT_APPEARANCE)).not.toBeNull();
			for (const attribute of ["data-covered", "data-leaving", "inert"]) {
				host.setAttribute(attribute, "");
				expect(nativeDockPayload(dock, DEFAULT_APPEARANCE)).toBeNull();
				host.removeAttribute(attribute);
			}
		} finally {
			document.body.append(dock);
			host.remove();
		}
	});

	it("rejects multiple selected tabs rather than painting an ambiguous route", () => {
		dock.querySelectorAll("a")[1]!.dataset.active = "true";
		expect(nativeDockPayload(dock, DEFAULT_APPEARANCE)).toBeNull();
	});

	it("uses the identical accent and foreground tokens as the fallback dock", () => {
		const tokens = themeTokens(colorsOf(DEFAULT_APPEARANCE));
		expect(nativeDockPayload(dock, DEFAULT_APPEARANCE)).toMatchObject({
			accent: tokens["--dock-accent"],
			foreground: tokens["--dock-foreground"],
		});
	});
});

it.each([true, false])(
	"uses the same System presentation colours in native payload with dark=%s",
	(dark) => {
		const effective = effectiveAppearance(
			DEFAULT_APPEARANCE,
			"system",
			dark,
		);
		const tokens = themeTokens(colorsOf(effective));
		expect(nativeDockPayload(dock, effective)).toMatchObject({
			light: !dark,
			accent: tokens["--dock-accent"],
			foreground: tokens["--dock-foreground"],
		});
	},
);
