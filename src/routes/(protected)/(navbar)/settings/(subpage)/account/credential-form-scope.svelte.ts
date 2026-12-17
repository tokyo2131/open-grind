import { onMount, untrack } from "svelte";

import {
	accountEpoch,
	isAccountEpochCurrent,
	registerAccountCache,
} from "#lib/api/account-caches.ts";
import { appLifecycle } from "#lib/api/app-lifecycle.svelte.ts";
import { appLockLocked } from "#lib/platform/app-lock.svelte.ts";
import { Generation } from "#lib/util/generation.ts";

export function credentialFormScope(clearDraft: () => void) {
	const owner = accountEpoch();
	const versions = new Generation();
	let mounted = $state(false);
	let visible = $state(false);
	let owns = $state(true);

	function invalidate() {
		versions.next();
		clearDraft();
	}

	function allowed() {
		return (
			mounted &&
			visible &&
			owns &&
			!document.hidden &&
			isAccountEpochCurrent(owner) &&
			appLifecycle.active &&
			!appLockLocked()
		);
	}

	onMount(() => {
		mounted = true;
		const stop = registerAccountCache({
			reset: () => {
				owns = false;
				invalidate();
			},
		});
		const refreshVisibility = () => {
			visible = !document.hidden;
			if (!visible) invalidate();
		};
		const hide = () => {
			visible = false;
			invalidate();
		};
		refreshVisibility();
		document.addEventListener("visibilitychange", refreshVisibility);
		window.addEventListener("pagehide", hide);
		window.addEventListener("pageshow", refreshVisibility);
		return () => {
			stop();
			document.removeEventListener("visibilitychange", refreshVisibility);
			window.removeEventListener("pagehide", hide);
			window.removeEventListener("pageshow", refreshVisibility);
			mounted = false;
			invalidate();
		};
	});

	$effect(() => {
		if (mounted && (!appLifecycle.active || appLockLocked()))
			untrack(invalidate);
	});

	return {
		allowed,
		capture: () => (allowed() ? versions.current : null),
		current: (version: number) => allowed() && !versions.isStale(version),
	};
}
