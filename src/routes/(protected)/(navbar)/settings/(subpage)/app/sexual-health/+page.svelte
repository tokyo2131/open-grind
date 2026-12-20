<script lang="ts">
	import Button from "#lib/components/ui/button/button.svelte";
	import { t } from "#lib/i18n/index.ts";
	import {
		appLockCanShowContent,
		appLockStatus,
	} from "#lib/platform/app-lock.svelte.ts";
	import { appointmentsIcs } from "#lib/sexual-health/ics.ts";
	import { computeProtectionStatus } from "#lib/sexual-health/prep-tracking.ts";
	import {
		addSexualHealthRecord,
		doseEvents,
		readSexualHealth,
		removeSexualHealthRecord,
		setPrepScheme,
		type SexualHealthRecord,
	} from "#lib/sexual-health/store.ts";

	let store = $state(readSexualHealth());
	let category = $state<SexualHealthRecord["category"]>("dose");
	let note = $state("");
	let doseRole = $state<NonNullable<SexualHealthRecord["doseRole"]>>("daily");
	const locked = $derived(
		appLockStatus().enabled && !appLockCanShowContent(),
	);
	const status = $derived(
		computeProtectionStatus(store.scheme, doseEvents(store), Date.now()),
	);
	const statusText = $derived.by(() => {
		switch (status.state) {
			case "protected":
				return t("settings.app.sexualHealth.status.protected");
			case "building":
				return t("settings.app.sexualHealth.status.building");
			case "unprotected":
				return t("settings.app.sexualHealth.status.unprotected");
			case "unknown":
				return t("settings.app.sexualHealth.status.unknown");
		}
	});
	const categoryText = {
		dose: "settings.app.sexualHealth.dose",
		encounter: "settings.app.sexualHealth.encounter",
		test: "settings.app.sexualHealth.test",
		appointment: "settings.app.sexualHealth.appointment",
	} as const;

	function refresh() {
		store = readSexualHealth();
	}

	function add() {
		addSexualHealthRecord({
			category,
			occurredAtMs: Date.now(),
			note: note.trim(),
			scheme: category === "dose" ? store.scheme : undefined,
			doseRole: category === "dose" ? doseRole : undefined,
		});
		note = "";
		refresh();
	}

	function exportIcs() {
		const blob = new Blob(
			[
				appointmentsIcs(
					store.records,
					t("settings.app.sexualHealth.appointment"),
				),
			],
			{ type: "text/calendar" },
		);
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = "nightgilt-appointments.ics";
		link.click();
		URL.revokeObjectURL(url);
	}
</script>

{#if locked}
	<p class="px-1 text-sm text-muted-foreground">
		{t("settings.app.sexualHealth.locked")}
	</p>
{:else}
	<p class="px-1 text-sm text-muted-foreground">
		{t("settings.app.sexualHealth.summary")}
	</p>
	<p class="px-1 text-sm">
		{statusText}
	</p>
	<label class="flex items-center gap-2 px-1 text-sm">
		{t("settings.app.sexualHealth.scheme")}
		<select
			class="rounded-md border bg-background px-2 py-1"
			value={store.scheme}
			onchange={(event) => {
				setPrepScheme(
					event.currentTarget.value === "on_demand"
						? "on_demand"
						: "daily",
				);
				refresh();
			}}
		>
			<option value="daily">{t("settings.app.sexualHealth.daily")}</option
			>
			<option value="on_demand"
				>{t("settings.app.sexualHealth.onDemand")}</option
			>
		</select>
	</label>
	<form
		class="flex flex-col gap-2 px-1"
		onsubmit={(event) => {
			event.preventDefault();
			add();
		}}
	>
		<select
			class="rounded-md border bg-background px-2 py-1 text-sm"
			bind:value={category}
			aria-label={t("settings.app.sexualHealth.category")}
		>
			<option value="dose">{t("settings.app.sexualHealth.dose")}</option>
			<option value="encounter"
				>{t("settings.app.sexualHealth.encounter")}</option
			>
			<option value="test">{t("settings.app.sexualHealth.test")}</option>
			<option value="appointment"
				>{t("settings.app.sexualHealth.appointment")}</option
			>
		</select>
		{#if category === "dose" && store.scheme === "on_demand"}
			<select
				class="rounded-md border bg-background px-2 py-1 text-sm"
				bind:value={doseRole}
				aria-label={t("settings.app.sexualHealth.doseRole")}
			>
				<option value="loading"
					>{t("settings.app.sexualHealth.loading")}</option
				>
				<option value="plus24"
					>{t("settings.app.sexualHealth.plus24")}</option
				>
				<option value="plus48"
					>{t("settings.app.sexualHealth.plus48")}</option
				>
			</select>
		{/if}
		<input
			class="rounded-md border bg-background px-2 py-1 text-sm"
			placeholder={t("settings.app.sexualHealth.note")}
			bind:value={note}
		/>
		<Button type="submit">{t("settings.app.sexualHealth.add")}</Button>
	</form>
	<ul class="px-1">
		{#each store.records as record (record.id)}
			<li class="flex items-center justify-between gap-2 py-1 text-sm">
				<span
					>{t(categoryText[record.category])} · {new Date(
						record.occurredAtMs,
					).toLocaleString()}
					{record.note}</span
				>
				<button
					type="button"
					class="text-xs text-muted-foreground"
					onclick={() => {
						removeSexualHealthRecord(record.id);
						refresh();
					}}
				>
					{t("settings.app.sexualHealth.remove")}
				</button>
			</li>
		{:else}
			<li class="text-sm text-muted-foreground">
				{t("settings.app.sexualHealth.empty")}
			</li>
		{/each}
	</ul>
	<Button type="button" variant="outline" onclick={exportIcs}>
		{t("settings.app.sexualHealth.exportIcs")}
	</Button>
{/if}
