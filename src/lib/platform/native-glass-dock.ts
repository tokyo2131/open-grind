import { invoke } from "@tauri-apps/api/core";

import {
	type Appearance,
	colorsOf,
	foregroundFor,
	isLight,
} from "#lib/theme/appearance.ts";
import { readableAccent } from "#lib/theme/contrast.ts";

type DockPayload = {
	rect: number[];
	labels: string[];
	dots: boolean[];
	active: number;
	accent: string;
	glass: string;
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
	if (active < 0) return null;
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
		accent: readableAccent(colors.accent, colors.background),
		glass: colors.glass,
		foreground: foregroundFor(colors.background),
		light: isLight(colors.background),
		rtl,
	};
}

/** The native view is never an input target. Stop painting on every failure or cleanup. */
export function startNativeGlassDock(
	dock: HTMLElement,
	appearance: () => Appearance,
	enabled: () => boolean,
): () => void {
	let stopped = false;
	let running = false;
	let pending = false;
	let epoch = 0;
	let visible = false;
	let privacyVerified = false;
	function hide(): void {
		epoch++;
		dock.removeAttribute("data-native-painted");
		if (visible || running)
			void invoke("set_native_glass_dock", { payload: null }).catch(
				() => {},
			);
		visible = false;
	}
	async function sync(): Promise<void> {
		if (stopped) return;
		if (running) {
			pending = true;
			return;
		}
		const payload =
			enabled() && privacyVerified
				? nativeDockPayload(dock, appearance())
				: null;
		if (!payload) {
			hide();
			return;
		}
		const stamp = epoch;
		running = true;
		try {
			const painted = await invoke<boolean>("set_native_glass_dock", {
				payload,
			});
			if (
				stopped ||
				stamp !== epoch ||
				!enabled() ||
				!nativeDockPayload(dock, appearance())
			) {
				void invoke("set_native_glass_dock", { payload: null }).catch(
					() => {},
				);
				return;
			}
			visible = painted === true;
			if (visible) dock.setAttribute("data-native-painted", "");
			else dock.removeAttribute("data-native-painted");
		} catch {
			hide();
		} finally {
			running = false;
			if (pending) {
				pending = false;
				void sync();
			}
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
			document.querySelector(
				'[aria-modal="true"], dialog[open], .pswp, [data-slot="app-lock"]',
			)
		) {
			hide();
		} else if (records.some(({ target }) => dock.contains(target))) {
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
			"aria-label",
			"data-active",
			"data-unread",
		],
	});
	const resize = new ResizeObserver(check);
	resize.observe(dock);
	document.addEventListener("visibilitychange", check);
	document.addEventListener("focusin", check);
	window.addEventListener("resize", check);
	window.addEventListener("pagehide", hide);
	// A failed or not-yet-hydrated lock read must never enable a native overlay.
	void invoke<{ enabled?: boolean }>("app_lock_status")
		.then((status) => {
			privacyVerified = status?.enabled === false;
			if (!stopped && privacyVerified) void sync();
		})
		.catch(() => {});
	return () => {
		stopped = true;
		hide();
		window.clearInterval(timer);
		observer.disconnect();
		resize.disconnect();
		document.removeEventListener("visibilitychange", check);
		document.removeEventListener("focusin", check);
		window.removeEventListener("resize", check);
		window.removeEventListener("pagehide", hide);
	};
}
