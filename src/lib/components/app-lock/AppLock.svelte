<script lang="ts">
	import FingerprintIcon from "phosphor-svelte/lib/FingerprintIcon";
	import { onMount, untrack } from "svelte";

	import { t } from "#lib/i18n/index.ts";
	import {
		appLockCanShowContent,
		appLockLocked,
		appLockLockedUntil,
		appLockResume,
		appLockStatus,
		appLockStatusFailed,
		refreshAppLock,
		startAppLock,
		unlockWithBiometrics,
		unlockWithPin,
	} from "#lib/platform/app-lock.svelte.ts";
	import {
		deleteDigit,
		pinDraft,
		pinLength,
		rejectPin,
		typeDigit,
		withLength,
	} from "#lib/platform/pin-flow.ts";
	import PinKeypad from "./PinKeypad.svelte";

	let draft = $state(pinDraft({ name: "current" }));
	let message = $state<string | null>(null);
	let busy = $state(false);
	let promptedFor = -1;
	let now = $state(Date.now());
	let announcement = $state("");
	let wasLockedOut = false;

	const waitSeconds = $derived(
		Math.max(0, Math.ceil((appLockLockedUntil() - now) / 1000)),
	);
	const lockedOut = $derived(waitSeconds > 0);
	const countdown = $derived(
		`${Math.floor(waitSeconds / 60)}:${String(waitSeconds % 60).padStart(2, "0")}`,
	);

	// Tick only while a lockout is running; the native lock is the authority,
	// this just mirrors its wait so the keypad stays off until it ends.
	$effect(() => {
		const until = appLockLockedUntil();
		const start = Date.now();
		now = start;
		if (until <= start) return;
		const timer = setInterval(() => {
			now = Date.now();
			if (now >= until) clearInterval(timer);
		}, 1000);
		return () => clearInterval(timer);
	});

	// Speak the lockout once when it starts and once when it ends, never
	// every second.
	$effect(() => {
		if (lockedOut && !wasLockedOut) {
			wasLockedOut = true;
			announcement = t("settings.app.pin.lockout.announce", {
				count: waitSeconds,
			});
		} else if (!lockedOut && wasLockedOut) {
			wasLockedOut = false;
			announcement = t("settings.app.pin.lockout.over");
		}
	});

	const locked = $derived(appLockLocked());
	const length = $derived(pinLength(appLockStatus().pinLength));

	// The saved PIN's length arrives with the status; follow it.
	$effect(() => {
		const next = length;
		untrack(() => (draft = withLength(draft, next)));
	});
	const biometrics = $derived(
		appLockStatus().biometrics && appLockStatus().biometricsAvailable,
	);

	onMount(() => startAppLock());

	async function biometric({ announce }: { announce: boolean }) {
		if (busy) return;
		busy = true;
		message = null;
		const unlocked = await unlockWithBiometrics();
		busy = false;
		if (unlocked) {
			draft = pinDraft({ name: "current" }, length);
			return;
		}
		if (announce) message = t("settings.app.pin.biometrics.failed");
	}

	$effect(() => {
		if (!locked || !biometrics) return;
		const generation = appLockResume();
		if (promptedFor === generation) return;
		promptedFor = generation;
		void biometric({ announce: false });
	});

	async function onDigit(digit: string) {
		if (busy || lockedOut) return;
		const step = typeDigit(draft, digit);
		draft = step.draft;
		message = null;
		if (step.submit === null) return;
		busy = true;
		const { outcome: result } = await unlockWithPin(step.submit.pin);
		busy = false;
		now = Date.now();
		if (result === "ok") {
			draft = pinDraft({ name: "current" }, length);
			return;
		}
		draft = rejectPin(pinDraft({ name: "current" }, length));
		if (result === "lockedOut") {
			message = null;
			return;
		}
		message =
			result === "wrong"
				? t("settings.app.pin.wrong")
				: t("settings.app.pin.failed");
	}

	function holdFocus(event: FocusEvent) {
		const root = event.currentTarget;
		if (!(root instanceof HTMLElement)) return;
		const next = event.relatedTarget;
		if (next instanceof Node && root.contains(next)) return;
		root.querySelector("button")?.focus();
	}
</script>

<svelte:window
	onkeydown={(event) => {
		if (!locked || busy || lockedOut) return;
		if (/^[0-9]$/.test(event.key)) {
			event.preventDefault();
			void onDigit(event.key);
		} else if (event.key === "Backspace") {
			event.preventDefault();
			draft = deleteDigit(draft);
		}
	}}
/>

{#if appLockStatusFailed()}
	<div
		class="fixed inset-0 z-[160000] flex flex-col items-center justify-center gap-4 bg-background p-6"
		data-slot="app-lock"
	>
		<p role="alert">{t("settings.app.pin.statusUnavailable")}</p>
		<button
			class="min-h-11 rounded-md border px-4"
			onclick={() => void refreshAppLock({ lock: true }).catch(() => {})}
		>
			{t("settings.app.pin.retry")}
		</button>
	</div>
{:else if !appLockCanShowContent() && !locked}
	<div
		class="fixed inset-0 z-[160000] bg-background"
		role="status"
		aria-label={t("settings.app.pin.loading")}
		data-slot="app-lock"
	></div>
{:else if locked}
	<div
		class="fixed inset-0 z-[160000] flex flex-col items-center justify-center gap-8 bg-background px-6"
		role="dialog"
		aria-modal="true"
		aria-labelledby="app-lock-title"
		data-slot="app-lock"
		tabindex="-1"
		onfocusout={holdFocus}
	>
		<div class="flex max-w-sm flex-col items-center gap-2 text-center">
			<p
				id="app-lock-title"
				class="text-lg font-medium tracking-tight text-foreground"
			>
				{t("settings.app.pin.enter")}
			</p>
			<p class="text-sm text-muted-foreground">
				{t("settings.app.pin.description")}
			</p>
		</div>
		<PinKeypad
			entry={draft.entry}
			{length}
			disabled={busy || lockedOut}
			{onDigit}
			onDelete={() => (draft = deleteDigit(draft))}
		/>
		{#if lockedOut}
			<div
				class="flex max-w-xs flex-col items-center gap-1 text-center text-sm"
				data-slot="app-lock-lockout"
			>
				<p class="font-medium text-destructive">
					{t("settings.app.pin.lockout.title")}
				</p>
				<p class="text-muted-foreground tabular-nums">
					{t("settings.app.pin.lockout.countdown", { time: countdown })}
				</p>
			</div>
		{/if}
		<p class="sr-only" role="status" aria-live="polite" aria-atomic="true">
			{announcement}
		</p>
		{#if message}
			<p
				class="max-w-xs text-center text-sm text-destructive"
				role="alert"
			>
				{message}
			</p>
		{/if}
		{#if biometrics}
			<button
				type="button"
				class="inline-flex min-h-11 items-center gap-2 rounded-full bg-muted px-4 text-sm font-medium"
				disabled={busy}
				onclick={() => void biometric({ announce: true })}
			>
				<FingerprintIcon class="size-5" />
				{t("settings.app.pin.biometrics.button")}
			</button>
		{/if}
	</div>
{/if}
