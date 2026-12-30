<script lang="ts">
	import { onMount } from "svelte";

	import PinKeypad from "#lib/components/app-lock/PinKeypad.svelte";
	import * as Item from "#lib/components/ui/item/index.ts";
	import SwitchField from "#lib/components/ui/switch-field/SwitchField.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { noteAppLockChanged } from "#lib/platform/app-lock.svelte.ts";
	import {
		APP_LOCK_OFF,
		appLockFailure,
		type AppLockStatus,
		appLockWaitSeconds,
		disableAppPin,
		readAppLockStatus,
		setAppBiometrics,
		setAppPin,
	} from "#lib/platform/app-lock.ts";
	import {
		deleteDigit,
		pinDraft,
		type PinDraft,
		pinLength,
		type PinLength,
		typeDigit,
		withLength,
	} from "#lib/platform/pin-flow.ts";

	type Mode = "idle" | "create" | "change" | "disable" | "biometrics";

	let status = $state<AppLockStatus>(APP_LOCK_OFF);
	let ready = $state(false);
	let mode = $state<Mode>("idle");
	let draft = $state<PinDraft>(pinDraft({ name: "choose" }));
	let held = $state<string | null>(null);
	let biometricTarget = $state(false);
	let message = $state<string | null>(null);
	let busy = $state(false);

	const prompt = $derived.by(() => {
		switch (draft.stage.name) {
			case "choose":
				return t("settings.app.pin.chooseLength", {
					digits: String(draft.length),
				});
			case "confirm":
			case "confirmReplacement":
				return t("settings.app.pin.confirm");
			case "replacement":
				return t("settings.app.pin.new");
			case "current":
				return t("settings.app.pin.current");
		}
	});

	onMount(() => {
		void readAppLockStatus()
			.then((next) => {
				status = next;
				ready = true;
			})
			.catch(() => {
				message = t("settings.app.pin.statusUnavailable");
			});
	});

	// The current PIN is typed at its saved length; a new one at the length
	// the user picks (4 by default, 6 for a stronger PIN).
	const choosingLength = $derived(
		(draft.stage.name === "choose" || draft.stage.name === "replacement") &&
			draft.entry.length === 0,
	);

	function chooseLength(length: PinLength) {
		draft = withLength(draft, length);
		message = null;
	}

	function lockoutTime(seconds: number): string {
		return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
	}

	function begin(next: Exclude<Mode, "idle">) {
		mode = next;
		message = null;
		held = null;
		draft =
			next === "create"
				? pinDraft({ name: "choose" })
				: pinDraft({ name: "current" }, pinLength(status.pinLength));
	}

	function idle() {
		mode = "idle";
		message = null;
		held = null;
		draft = pinDraft({ name: "choose" });
	}

	function saved(next: AppLockStatus) {
		status = next;
		noteAppLockChanged(next);
		idle();
	}

	// Same hardware-keyboard entry as the lock screen (AppLock.svelte).
	function onKeydown(event: KeyboardEvent) {
		if (mode === "idle" || busy || event.defaultPrevented) return;
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const target = event.target;
		if (
			target instanceof HTMLElement &&
			(target.isContentEditable ||
				target instanceof HTMLInputElement ||
				target instanceof HTMLTextAreaElement)
		)
			return;
		if (/^[0-9]$/.test(event.key)) {
			event.preventDefault();
			void onDigit(event.key);
		} else if (event.key === "Backspace") {
			event.preventDefault();
			draft = deleteDigit(draft);
		}
	}

	async function onDigit(digit: string) {
		if (busy || mode === "idle") return;
		const step = typeDigit(draft, digit);
		draft = step.draft;
		message = null;
		if (step.submit === null) return;
		if (step.submit.kind === "current" && mode === "change") {
			held = step.submit.pin;
			draft = pinDraft({ name: "replacement" }, draft.length);
			return;
		}
		busy = true;
		try {
			if (step.submit.kind === "new") {
				await setAppPin(step.submit.pin, null);
			} else if (step.submit.kind === "replacement") {
				await setAppPin(step.submit.pin, held);
			} else if (mode === "disable") {
				await disableAppPin(step.submit.pin);
			} else {
				await setAppBiometrics(step.submit.pin, biometricTarget);
			}
			saved(await readAppLockStatus());
		} catch (error) {
			const reason = appLockFailure(error);
			if (
				mode === "biometrics" &&
				(reason === "biometricsUnavailable" ||
					reason === "biometricsFailed")
			) {
				// The PIN was fine; the device said no. Leave biometrics as
				// they were, re-read whether the device can use them, and say
				// why.
				const why =
					reason === "biometricsUnavailable"
						? t("settings.app.pin.biometrics.unavailable")
						: t("settings.app.pin.biometrics.notConfirmed");
				idle();
				message = why;
				try {
					status = await readAppLockStatus();
				} catch {
					// Keep the last status; the message already explains.
				}
				return;
			}
			if (mode === "change" && reason !== "store") {
				// The current PIN is what failed: ask for it again rather than
				// leaving the user on the new-PIN step with a "don't match".
				held = null;
				draft = pinDraft(
					{ name: "current" },
					pinLength(status.pinLength),
				);
			} else {
				draft = { ...draft, entry: "", mismatch: false };
			}
			message =
				reason === "wrongPin"
					? t("settings.app.pin.wrong")
					: reason === "lockedOut"
						? `${t("settings.app.pin.lockout.title")}. ${t(
								"settings.app.pin.lockout.countdown",
								{
									time: lockoutTime(
										appLockWaitSeconds(error),
									),
								},
							)}`
						: t("settings.app.pin.failed");
		} finally {
			busy = false;
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

<p class="text-sm text-muted-foreground">{t("settings.app.pin.description")}</p>
{#if message && !ready}
	<p class="text-sm text-destructive" role="alert">{message}</p>
{/if}
{#if ready && mode === "idle"}
	<div class="flex flex-col gap-3" data-slot="pin-settings">
		{#if message}
			<p class="text-sm text-destructive" role="alert">{message}</p>
		{/if}
		{#if !status.enabled}
			<Item.Root variant="outline">
				{#snippet child({ props })}
					<button
						type="button"
						{...props}
						onclick={() => begin("create")}
					>
						<Item.Content>
							<Item.Title>{t("settings.app.pin.set")}</Item.Title>
						</Item.Content>
					</button>
				{/snippet}
			</Item.Root>
		{:else}
			<Item.Root variant="outline">
				{#snippet child({ props })}
					<button
						type="button"
						{...props}
						onclick={() => begin("change")}
					>
						<Item.Content>
							<Item.Title
								>{t("settings.app.pin.change")}</Item.Title
							>
						</Item.Content>
					</button>
				{/snippet}
			</Item.Root>
			<Item.Root variant="outline">
				{#snippet child({ props })}
					<button
						type="button"
						{...props}
						onclick={() => begin("disable")}
					>
						<Item.Content>
							<Item.Title
								>{t("settings.app.pin.disable")}</Item.Title
							>
						</Item.Content>
					</button>
				{/snippet}
			</Item.Root>
			{#if status.biometricsAvailable}
				<SwitchField
					title={t("settings.app.pin.biometrics.title")}
					description={t("settings.app.pin.biometrics.description")}
					bind:checked={
						() => status.biometrics,
						(enabled) => {
							biometricTarget = enabled;
							begin("biometrics");
						}
					}
				/>
			{/if}
		{/if}
	</div>
{:else if mode !== "idle"}
	<div class="flex flex-col items-center gap-6" data-slot="pin-entry">
		<p class="text-center text-base font-medium" aria-live="polite">
			{prompt}
		</p>
		{#if choosingLength}
			<div
				class="inline-flex rounded-full bg-muted p-1"
				role="radiogroup"
				aria-label={t("settings.app.pin.length.label")}
			>
				{#each [4, 6] as const as length (length)}
					<button
						type="button"
						role="radio"
						aria-checked={draft.length === length}
						class={[
							"min-h-11 rounded-full px-4 text-sm font-medium",
							{
								"bg-background text-foreground shadow-sm":
									draft.length === length,
								"text-muted-foreground":
									draft.length !== length,
							},
						]}
						disabled={busy}
						onclick={() => chooseLength(length)}
					>
						{length === 4
							? t("settings.app.pin.length.four")
							: t("settings.app.pin.length.six")}
					</button>
				{/each}
			</div>
		{/if}
		<PinKeypad
			entry={draft.entry}
			length={draft.length}
			disabled={busy}
			{onDigit}
			onDelete={() => (draft = deleteDigit(draft))}
		/>
		{#if draft.mismatch}
			<p class="text-center text-sm text-destructive" role="alert">
				{t("settings.app.pin.mismatch")}
			</p>
		{:else if message}
			<p class="text-center text-sm text-destructive" role="alert">
				{message}
			</p>
		{/if}
		<button
			type="button"
			class="min-h-11 rounded-full px-4 text-sm text-muted-foreground"
			disabled={busy}
			onclick={idle}
		>
			{t("common.actions.cancel")}
		</button>
	</div>
{/if}
