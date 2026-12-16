import { invoke } from "@tauri-apps/api/core";

import {
	type Appearance,
	colorsOf,
	isLight,
	themeTokens,
} from "#lib/theme/appearance.ts";

type DockPayload = {
	rect: number[];
	labels: string[];
	dots: boolean[];
	active: number;
	accent: string;
	foreground: string;
	light: boolean;
	rtl: boolean;
};

export function nativeDockPayload(
	dock: HTMLElement,
	appearance: Appearance,
): DockPayload | null {
	if (
		document.visibilityState === "hidden" ||
		!dock.isConnected ||
		Number(document.documentElement.dataset.systemTextScale ?? 1) > 1.05 ||
		dock.closest("[inert], [data-covered], [data-leaving]") ||
		document.querySelector(
			'[aria-modal="true"], dialog[open], .pswp, [data-slot="app-lock"]',
		) ||
		(dock.contains(document.activeElement) &&
			document.activeElement?.matches(":focus-visible"))
	)
		return null;
	if (
		window.visualViewport &&
		Math.abs(window.visualViewport.scale - 1) > 0.01
	)
		return null;
	const box = dock.getBoundingClientRect();
	if (
		box.width < 245 ||
		box.height < 44 ||
		box.height > 90 ||
		box.top < 0 ||
		box.bottom > window.innerHeight + 1 ||
		box.left < 0 ||
		box.right > window.innerWidth + 1
	)
		return null;
	const links = Array.from(
		dock.querySelectorAll<HTMLAnchorElement>("a[data-dock-tab]"),
	);
	if (links.length !== 4) return null;
	const active = links.findIndex((link) => link.dataset.active === "true");
	if (active < 0 || links.filter((link) => link.dataset.active === "true").length !== 1) return null;
	// Only paint above the currently visible, unobstructed navigation.
	const rtl = getComputedStyle(dock).direction === "rtl";
	for (const [index, link] of links.entries()) {
		const r = link.getBoundingClientRect();
		const hit = document.elementFromPoint(
			r.x + r.width / 2,
			r.y + r.height / 2,
		);
		if (!hit || !link.contains(hit)) return null;
		const expected =
			box.left +
			3 +
			((box.width - 6) *
				((rtl ? links.length - 1 - index : index) + 0.5)) /
				links.length;
		if (Math.abs(r.x + r.width / 2 - expected) > 5 || r.width < 44)
			return null;
	}
	const colors = colorsOf(appearance);
	const tokens = themeTokens(colors);
	return {
		rect: [box.x, box.y, box.width, box.height, window.innerWidth],
		labels: links.map(
			(link) =>
				link.getAttribute("aria-label") ||
				link.textContent?.trim() ||
				"",
		),
		dots: links.map((link) => link.dataset.unread === "true"),
		active,
		accent: tokens["--dock-accent"]!,
		foreground: tokens["--dock-foreground"]!,
		light: isLight(colors.background),
		rtl,
	};
}

const dockSession = Math.random().toString(36).slice(2);
let nextPaintToken = 0;
const paintAttribute = "data-native-painted";
const paintLeaseMs = 1500;
const fallbackDeadlineMs = 1850;
const handoffMs = 350;
const blockingSelector =
	'[aria-modal="true"], dialog[open], .pswp, [data-slot="app-lock"]';

// When one NavBar unmounts and another mounts (Browse -> Inbox swaps the
// layout that owns the dock), the outgoing dock leaves its native paint
// claim here briefly instead of hiding it. The incoming dock adopts it, so
// UIKit keeps drawing one bar rather than hiding, showing the HTML pill and
// repainting. Unclaimed, it is hidden after handoffMs; UIKit's own lease
// still expires it regardless.
let handoff: { token: string; timer: number } | null = null;

function takeHandoff(): string | undefined {
	if (!handoff) return undefined;
	window.clearTimeout(handoff.timer);
	const { token } = handoff;
	handoff = null;
	return token;
}

/** Paint and forward native tab taps only while the underlying links are usable. */
export function startNativeGlassDock(
	dock: HTMLElement,
	appearance: () => Appearance,
	enabled: () => boolean,
): () => void {
	let stopped = false;
	let running = false;
	let hiding = false;
	let pending = false;
	let epoch = 0;
	let token: string | undefined;
	let privacyVerified = false;
	let privacyKnown = false;
	let bridgeStalled = false;
	let adoptWatchdog: number | undefined;

	function releasePaint(owner: string): void {
		if (dock.getAttribute(paintAttribute) === owner)
			dock.removeAttribute(paintAttribute);
	}
	function drain(): void {
		if (pending && !stopped) {
			pending = false;
			void sync();
		}
	}
	async function hideClaim(): Promise<void> {
		if (running || hiding || !token) return;
		const owner = token;
		token = undefined;
		hiding = true;
		const watchdog = window.setTimeout(() => {
			bridgeStalled = true;
			releasePaint(owner);
		}, fallbackDeadlineMs);
		try {
			await invoke("set_native_glass_dock", {
				payload: { hideToken: owner },
			});
		} catch {
			// If IPC stalls, allow the native lease to expire before repainting HTML.
			await new Promise((resolve) => window.setTimeout(resolve, 1550));
		} finally {
			window.clearTimeout(watchdog);
			releasePaint(owner);
			hiding = false;
			drain();
		}
	}
	function hide(): void {
		epoch++;
		pending = false;
		void hideClaim();
	}
	async function sync(): Promise<void> {
		if (stopped) return;
		if (running || hiding || (token && !privacyKnown)) {
			// An adopted claim waits for this dock's own lock check.
			pending = true;
			return;
		}
		const payload =
			enabled() && privacyVerified && !bridgeStalled
				? nativeDockPayload(dock, appearance())
				: null;
		if (!payload) {
			hide();
			return;
		}
		const stamp = epoch;
		const owner = token ?? dockSession + (++nextPaintToken).toString(36);
		token = owner;
		// UIKit can paint before the bridge reply reaches the webview.
		if (dock.getAttribute(paintAttribute) !== owner)
			dock.setAttribute(paintAttribute, owner);
		running = true;
		const paintDeadlineMs = Date.now() + paintLeaseMs;
		// If the webview never receives an IPC response, preserve navigation
		// after UIKit's absolute lease deadline rather than leaving a blank dock.
		const watchdog = window.setTimeout(() => {
			bridgeStalled = true;
			pending = false;
			releasePaint(owner);
		}, fallbackDeadlineMs);
		let mustHide = false;
		try {
			const painted = await invoke<boolean>("set_native_glass_dock", {
				payload: { ...payload, paintToken: owner, paintDeadlineMs },
			});
			if (!painted) {
				releasePaint(owner);
				token = undefined;
			} else {
				mustHide =
					stopped ||
					bridgeStalled ||
					stamp !== epoch ||
					!enabled() ||
					!nativeDockPayload(dock, appearance());
			}
		} catch {
			mustHide = true;
		} finally {
			window.clearTimeout(watchdog);
			running = false;
			if (mustHide) void hideClaim();
			else drain();
		}
	}
	const check = () => {
		if (!enabled() || !nativeDockPayload(dock, appearance())) hide();
		else void sync();
	};
	// Heartbeat is a native lease, not an animation loop. A native timer removes
	// stale chrome if the webview freezes, navigates away or stops communicating.
	const timer = window.setInterval(check, 500);
	const observer = new MutationObserver((records) => {
		if (
			document.querySelector(blockingSelector)
		) {
			hide();
		} else if (
			records.some(({ target, attributeName }) =>
				dock.contains(target) ||
				(["inert", "data-covered", "data-leaving", "hidden"].includes(attributeName ?? "") &&
					target instanceof Element &&
					target.contains(dock)),
			)
		) {
			check();
		}
	});
	observer.observe(document.body, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: [
			"aria-modal",
			"open",
			"inert",
			"data-covered",
			"data-leaving",
			"hidden",
			"aria-label",
			"data-active",
			"data-unread",
		],
	});
	const resize = new ResizeObserver(check);
	resize.observe(dock);
	document.addEventListener("visibilitychange", check);
	document.addEventListener("focusin", check);
	document.addEventListener("focusout", check);
	window.addEventListener("resize", check);
	window.addEventListener("pagehide", hide);
	// A failed or not-yet-hydrated lock read must never enable a native overlay.
	const adopted = takeHandoff();
	if (adopted) {
		token = adopted;
		dock.setAttribute(paintAttribute, adopted);
		// Never leave an adopted claim hiding the web dock without a verdict.
		adoptWatchdog = window.setTimeout(() => {
			if (privacyKnown) return;
			privacyKnown = true;
			hide();
		}, fallbackDeadlineMs);
	}
	void invoke<{ enabled?: boolean }>("app_lock_status")
		.then((status) => {
			privacyVerified = status?.enabled === false;
		})
		.catch(() => {})
		.finally(() => {
			window.clearTimeout(adoptWatchdog);
			privacyKnown = true;
			if (stopped) return;
			pending = false;
			if (privacyVerified) void sync();
			else hide();
		});
	return () => {
		stopped = true;
		window.clearTimeout(adoptWatchdog);
		const owner = token;
		if (
			owner &&
			!running &&
			!hiding &&
			!bridgeStalled &&
			enabled() &&
			!document.querySelector(blockingSelector)
		) {
			// Navigation, not a block: let the next dock take over the paint.
			token = undefined;
			epoch++;
			pending = false;
			takeHandoff();
			handoff = {
				token: owner,
				timer: window.setTimeout(() => {
					if (handoff?.token !== owner) return;
					handoff = null;
					void invoke("set_native_glass_dock", {
						payload: { hideToken: owner },
					}).catch(() => {});
				}, handoffMs),
			};
		} else {
			hide();
		}
		window.clearInterval(timer);
		observer.disconnect();
		resize.disconnect();
		document.removeEventListener("visibilitychange", check);
		document.removeEventListener("focusin", check);
		document.removeEventListener("focusout", check);
		window.removeEventListener("resize", check);
		window.removeEventListener("pagehide", hide);
	};
}
