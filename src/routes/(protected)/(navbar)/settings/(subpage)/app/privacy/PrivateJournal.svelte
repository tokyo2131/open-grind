<script lang="ts">
	import { onMount, tick } from "svelte";

	import {
		accountEpoch,
		isAccountEpochCurrent,
		registerAccountCache,
	} from "#lib/api/account-caches.ts";
	import { appLifecycle } from "#lib/api/app-lifecycle.svelte.ts";
	import Button from "#lib/components/ui/button/button.svelte";
	import * as ResponsiveDialog from "#lib/components/ui/responsive-dialog/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { PrivateJournalState } from "#lib/journal/private-journal-state.svelte.ts";
	import {
		journalCategories,
		type JournalDetails,
		journalNoteMaxBytes,
	} from "#lib/journal/private-journal.ts";
	import {
		decodeJournalNote,
		encodeJournalNote,
		filterJournalEntries,
	} from "#lib/journal/structured-notes.ts";
	import {
		appLockCanShowContent,
		appLockStatus,
	} from "#lib/platform/app-lock.svelte.ts";
	import { looksLikeIos } from "#lib/platform/os.ts";

	const owner = accountEpoch();
	const supported = !__DEMO__ && looksLikeIos();
	let focusedPage = $state(false);
	let accountCurrent = $state(true);
	let opened = $state(false);
	let category = $state<JournalDetails["category"]>("medication");
	let date = $state("");
	let note = $state("");
	let label = $state("");
	let detail = $state("");
	let filter = $state<JournalDetails["category"] | "all">("all");
	let search = $state("");
	const encoded = $derived(encodeJournalNote({ label, detail, note }));
	const fieldLabels = {
		medication: [
			"settings.app.privateJournal.medicationName",
			"settings.app.privateJournal.medicationDetail",
		],
		encounter: [
			"settings.app.privateJournal.encounterLabel",
			"settings.app.privateJournal.encounterDetail",
		],
		test: [
			"settings.app.privateJournal.testName",
			"settings.app.privateJournal.testResult",
		],
		appointment: [
			"settings.app.privateJournal.appointmentName",
			"settings.app.privateJournal.appointmentStatus",
		],
	} as const;
	let confirming = $state<"enable" | "erase" | number | null>(null);
	let locallyErased = $state(false);
	let cancelButton = $state<HTMLElement | null>(null);
	const pinConfigured = $derived(appLockStatus().enabled);
	const available = $derived(
		supported &&
			focusedPage &&
			accountCurrent &&
			appLifecycle.active &&
			appLockCanShowContent() &&
			pinConfigured,
	);
	const isVisible = () =>
		available && opened && isAccountEpochCurrent(owner) && !document.hidden;
	const journal = new PrivateJournalState(isVisible);
	const visibleRows = $derived(
		filterJournalEntries(journal.rows, filter, search),
	);
	const noteTooLong = $derived(
		new TextEncoder().encode(encoded).length > journalNoteMaxBytes,
	);
	const dateMs = $derived(date ? Date.parse(`${date}T00:00:00Z`) : NaN);

	function resetForm() {
		note = "";
		label = "";
		detail = "";
		date = "";
		category = "medication";
		confirming = null;
	}

	function unmountPane() {
		opened = false;
		journal.close();
		locallyErased = false;
		filter = "all";
		search = "";
		resetForm();
	}

	onMount(() => {
		if (!supported) return;
		const stop = registerAccountCache({
			reset() {
				accountCurrent = false;
				unmountPane();
			},
		});
		const show = () => {
			focusedPage = !document.hidden;
			if (!focusedPage) unmountPane();
		};
		const hide = () => {
			focusedPage = false;
			unmountPane();
		};
		show();
		document.addEventListener("visibilitychange", show);
		window.addEventListener("pagehide", hide);
		window.addEventListener("pageshow", show);
		return () => {
			stop();
			document.removeEventListener("visibilitychange", show);
			window.removeEventListener("pagehide", hide);
			window.removeEventListener("pageshow", show);
			unmountPane();
		};
	});

	$effect(() => {
		if (!available && opened) unmountPane();
	});

	function open() {
		if (!available) return;
		opened = true;
		void journal.open();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (
			!isVisible() ||
			confirming !== null ||
			noteTooLong ||
			!Number.isSafeInteger(dateMs) ||
			dateMs < 0
		)
			return;
		const details = { category, occurredAtMs: dateMs, note: encoded };
		if (await journal.add(details)) resetForm();
	}

	function privateKeyboard(element: HTMLTextAreaElement | HTMLInputElement) {
		element.setAttribute("autocorrect", "off");
	}

	async function ask(choice: typeof confirming) {
		if (!isVisible() || journal.busy) return;
		confirming = choice;
		await tick();
		if (isVisible() && confirming === choice) cancelButton?.focus();
	}

	async function confirm() {
		if (!isVisible() || journal.busy) return;
		const choice = confirming;
		confirming = null;
		if (choice === "enable") await journal.enable();
		if (choice === "erase" && (await journal.erase()) && isVisible()) {
			locallyErased = true;
			resetForm();
		}
		if (typeof choice === "number") await journal.remove(choice);
	}

	const categoryText = {
		medication: "settings.app.privateJournal.categories.medication",
		encounter: "settings.app.privateJournal.categories.encounter",
		test: "settings.app.privateJournal.categories.test",
		appointment: "settings.app.privateJournal.categories.appointment",
	} as const;

	const dateDisplay = new Intl.DateTimeFormat(undefined, {
		dateStyle: "medium",
		timeZone: "UTC",
	});
	function dateLabel(timestamp: number) {
		return dateDisplay.format(timestamp);
	}
</script>

{#if supported && accountCurrent}
	<section class="rounded-xl border border-border p-3">
		<h2 class="font-semibold">{t("settings.app.privateJournal.title")}</h2>
		<p class="mt-1 text-sm text-muted-foreground">
			{t(
				pinConfigured
					? "settings.app.privateJournal.summary"
					: "settings.app.privateJournal.configurePin",
			)}
		</p>
		<Button
			class="mt-2"
			variant="outline"
			disabled={!available}
			aria-haspopup="dialog"
			aria-expanded={opened}
			onclick={open}
		>
			{t("settings.app.privateJournal.open")}
		</Button>
	</section>
{/if}

<ResponsiveDialog.Root
	bind:open={
		() => opened,
		(next) => {
			if (!next) unmountPane();
		}
	}
>
	<ResponsiveDialog.Content class="flex flex-col" data-autofocus>
		<ResponsiveDialog.Header>
			<ResponsiveDialog.Title
				>{t(
					"settings.app.privateJournal.title",
				)}</ResponsiveDialog.Title
			>
			<ResponsiveDialog.Description
				>{t(
					"settings.app.privateJournal.summary",
				)}</ResponsiveDialog.Description
			>
		</ResponsiveDialog.Header>
		<ResponsiveDialog.Body
			class="space-y-3 px-3 py-2"
			aria-busy={journal.busy}
		>
			{#if opened && available}
				{#if confirming !== null}
					<p>
						{t(
							confirming === "enable"
								? "settings.app.privateJournal.confirmEnable"
								: confirming === "erase"
									? "settings.app.privateJournal.confirmErase"
									: "settings.app.privateJournal.confirmRemove",
						)}
					</p>
					<div class="flex flex-wrap gap-2">
						<Button onclick={() => void confirm()}
							>{t("settings.app.privateJournal.confirm")}</Button
						>
						<Button
							variant="outline"
							bind:ref={cancelButton}
							onclick={() => (confirming = null)}
							>{t("common.actions.cancel")}</Button
						>
					</div>
				{:else if locallyErased}
					<p role="status">
						{t("settings.app.privateJournal.erased")}
					</p>
				{:else if journal.pane === "loading"}
					<p role="status">{t("common.spinner.a11y.loading")}</p>
				{:else if journal.pane === "unavailable" || journal.pane === "updateUnconfirmed"}
					<p role="alert">
						{t(
							journal.pane === "unavailable"
								? "settings.app.privateJournal.unavailable"
								: "settings.app.privateJournal.unconfirmed",
						)}
					</p>
				{:else if journal.pane === "off"}
					<Button onclick={() => void ask("enable")}
						>{t("settings.app.privateJournal.enable")}</Button
					>
				{:else if journal.pane === "on"}
					<form class="space-y-3" onsubmit={save}>
						<label class="block">
							<span class="block text-sm font-medium"
								>{t(
									"settings.app.privateJournal.category",
								)}</span
							>
							<select
								class="w-full rounded-md border border-border bg-background p-2"
								bind:value={category}
								onchange={() => {
									label = "";
									detail = "";
								}}
								disabled={journal.busy}
							>
								{#each journalCategories as option (option)}
									<option value={option}
										>{t(categoryText[option])}</option
									>
								{/each}
							</select>
						</label>
						<label class="block">
							<span class="block text-sm font-medium"
								>{t("settings.app.privateJournal.date")}</span
							>
							<input
								class="w-full rounded-md border border-border bg-background p-2"
								type="date"
								required
								bind:value={date}
								disabled={journal.busy}
							/>
						</label>
						{#each fieldLabels[category] as field, index (field)}
							<label class="block">
								<span class="block text-sm font-medium"
									>{t(field)}</span
								>
								<input
									type="text"
									maxlength={100}
									autocomplete="off"
									autocapitalize="off"
									spellcheck={false}
									class="w-full rounded-md border border-border bg-background p-2"
									value={index === 0 ? label : detail}
									oninput={(event) => {
										if (index === 0)
											label = event.currentTarget.value;
										else detail = event.currentTarget.value;
									}}
									disabled={journal.busy}
								/>
							</label>
						{/each}
						<label class="block">
							<span class="block text-sm font-medium"
								>{t("settings.app.privateJournal.note")}</span
							>
							<textarea
								class="w-full resize-y rounded-md border border-border bg-background p-2"
								rows="2"
								maxlength={journalNoteMaxBytes}
								autocomplete="off"
								autocapitalize="off"
								use:privateKeyboard
								spellcheck={false}
								bind:value={note}
								disabled={journal.busy}
							></textarea>
						</label>
						{#if noteTooLong}<p role="alert">
								{t("settings.app.privateJournal.noteLimit")}
							</p>{/if}
						<Button
							type="submit"
							disabled={journal.busy || !date || noteTooLong}
							>{t("settings.app.privateJournal.add")}</Button
						>
					</form>
					{#if journal.rows.length === 0}
						<p class="text-sm text-muted-foreground">
							{t("settings.app.privateJournal.empty")}
						</p>
					{:else}
						<div class="grid gap-2">
							<label class="grid gap-1 text-sm"
								>{t("settings.app.privateJournal.filter")}
								<select
									bind:value={filter}
									class="rounded-md border border-border bg-background p-2"
								>
									<option value="all"
										>{t(
											"settings.app.privateJournal.allCategories",
										)}</option
									>
									{#each journalCategories as option (option)}<option
											value={option}
											>{t(categoryText[option])}</option
										>{/each}
								</select>
							</label>
							<label class="grid gap-1 text-sm"
								>{t("settings.app.privateJournal.search")}
								<input
									type="search"
									bind:value={search}
									autocomplete="off"
									autocapitalize="off"
									spellcheck={false}
									class="rounded-md border border-border bg-background p-2"
								/>
							</label>
							{#if visibleRows.length === 0}<p role="status">
									{t("settings.app.privateJournal.noMatches")}
								</p>{/if}
						</div>
						<ul
							class="divide-y divide-border select-none"
							aria-label={t("settings.app.privateJournal.title")}
						>
							{#each visibleRows as row (row.id)}
								{@const record = decodeJournalNote(
									row.details.note,
								)}
								<li
									class="flex flex-wrap items-start justify-between gap-2 py-2"
								>
									<div class="min-w-0 flex-1">
										<p class="font-medium">
											{t(
												categoryText[
													row.details.category
												],
											)} · {dateLabel(
												row.details.occurredAtMs,
											)}
										</p>
										{#if record.label || record.detail}<p
												class="text-sm font-medium wrap-anywhere"
												translate="no"
											>
												{[record.label, record.detail]
													.filter(Boolean)
													.join(" · ")}
											</p>{/if}
										{#if record.note}<p
												class="text-sm wrap-anywhere"
												translate="no"
											>
												{record.note}
											</p>{/if}
									</div>
									<Button
										size="sm"
										variant="ghost"
										disabled={journal.busy}
										onclick={() => void ask(row.id)}
										>{t(
											"settings.app.privateJournal.remove",
										)}</Button
									>
								</li>
							{/each}
						</ul>
					{/if}
					<Button
						variant="destructive"
						disabled={journal.busy}
						onclick={() => void ask("erase")}
						>{t("settings.app.privateJournal.erase")}</Button
					>
				{/if}
			{/if}
		</ResponsiveDialog.Body>
		<ResponsiveDialog.Footer>
			<Button variant="outline" onclick={unmountPane}
				>{t("common.actions.close")}</Button
			>
		</ResponsiveDialog.Footer>
	</ResponsiveDialog.Content>
</ResponsiveDialog.Root>
