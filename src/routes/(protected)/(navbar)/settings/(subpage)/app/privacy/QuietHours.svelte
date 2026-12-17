<script lang="ts">
	import { onMount } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import {
		preferencesLoaded,
		preferencesSnapshot,
		setPreferences,
	} from "#lib/app-data/preferences.svelte.ts";
	import Button from "#lib/components/ui/button/button.svelte";
	import { t } from "#lib/i18n/index.ts";
	import {
		formatQuietTime,
		parseQuietTime,
		type QuietHours,
		quietHoursActive,
	} from "#lib/presence/quiet-hours.ts";
	import { getNow } from "#lib/util/now.ts";

	const owner = accountEpoch();
	const heading = $props.id();
	const schedule = $derived(preferencesSnapshot().quietHours);
	const active = $derived(quietHoursActive(schedule, getNow()));
	let owned = $state(true);
	let mounted = false;
	let editing = $state(false);
	let busy = $state(false);
	let failed = $state(false);
	let start = $state("");
	let end = $state("");
	const startMinute = $derived(parseQuietTime(start));
	const endMinute = $derived(parseQuietTime(end));
	const valid = $derived(
		startMinute !== null && endMinute !== null && startMinute !== endMinute,
	);
	const available = $derived(owned && preferencesLoaded());

	onMount(() => {
		mounted = true;
		const stop = registerAccountCache({
			reset() {
				owned = false;
				editing = false;
				start = "";
				end = "";
				failed = false;
			},
		});
		return () => {
			mounted = false;
			stop();
		};
	});

	function beginEdit() {
		if (!available || busy) return;
		failed = false;
		start = schedule ? formatQuietTime(schedule.startMinute) : "22:00";
		end = schedule ? formatQuietTime(schedule.endMinute) : "07:00";
		editing = true;
	}

	async function save(next: QuietHours | null) {
		if (!available || busy || !isAccountEpochCurrent(owner)) return;
		const owns = () => isAccountEpochCurrent(owner);
		busy = true;
		failed = false;
		try {
			await setPreferences({ quietHours: next }, owns);
			if (owns() && mounted) editing = false;
		} catch {
			if (owns() && mounted) failed = true;
		} finally {
			if (owns() && mounted) busy = false;
		}
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (startMinute === null || endMinute === null || !valid) return;
		void save({ startMinute, endMinute });
	}
</script>

{#if owned}
	<section
		class="space-y-2 rounded-xl border border-border p-3"
		aria-labelledby={heading}
	>
		<h2 id={heading} class="text-base font-semibold">
			{t("settings.app.quietHours.title")}
		</h2>
		<p class="text-sm text-muted-foreground">
			{t("settings.app.quietHours.description")}
		</p>
		{#if failed}
			<p class="text-sm text-destructive" role="alert">
				{t("settings.app.quietHours.failed")}
			</p>
		{/if}
		{#if schedule}
			<p class="text-sm" role="status">
				{t("settings.app.quietHours.window", {
					start: formatQuietTime(schedule.startMinute),
					end: formatQuietTime(schedule.endMinute),
				})}
				{active ? t("settings.app.quietHours.active") : ""}
			</p>
		{/if}
		{#if editing}
			<form class="space-y-2" onsubmit={submit}>
				<fieldset disabled={busy} class="grid grid-cols-2 gap-2">
					<label class="min-w-0">
						<span class="block text-sm font-medium"
							>{t("settings.app.quietHours.start")}</span
						>
						<input
							class="w-full min-w-0 rounded-md border border-border bg-background p-2"
							type="time"
							required
							bind:value={start}
						/>
					</label>
					<label class="min-w-0">
						<span class="block text-sm font-medium"
							>{t("settings.app.quietHours.end")}</span
						>
						<input
							class="w-full min-w-0 rounded-md border border-border bg-background p-2"
							type="time"
							required
							bind:value={end}
						/>
					</label>
				</fieldset>
				{#if startMinute !== null && startMinute === endMinute}
					<p role="status" class="text-sm">
						{t("settings.app.quietHours.different")}
					</p>
				{/if}
				<div class="flex flex-wrap gap-2">
					<Button type="submit" disabled={busy || !valid}
						>{t("settings.app.quietHours.save")}</Button
					>
					<Button
						variant="ghost"
						disabled={busy}
						onclick={() => {
							editing = false;
							failed = false;
						}}>{t("common.actions.cancel")}</Button
					>
				</div>
			</form>
		{:else}
			<div class="flex flex-wrap gap-2">
				<Button
					variant="outline"
					disabled={!available || busy}
					onclick={beginEdit}
				>
					{t(
						schedule
							? "settings.app.quietHours.edit"
							: "settings.app.quietHours.set",
					)}
				</Button>
				{#if schedule}
					<Button
						variant="ghost"
						disabled={!available || busy}
						onclick={() => void save(null)}
						>{t("settings.app.quietHours.turnOff")}</Button
					>
				{/if}
			</div>
		{/if}
	</section>
{/if}
