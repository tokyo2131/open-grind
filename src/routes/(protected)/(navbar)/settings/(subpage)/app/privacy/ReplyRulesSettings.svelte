<script lang="ts">
	import { page } from "$app/state";
	import { onMount } from "svelte";

	import { registerAccountCache } from "#lib/api/account-caches.ts";
	import { preferencesLoaded } from "#lib/app-data/preferences.svelte.ts";
	import {
		editReplyRules,
		replyRulesFor,
	} from "#lib/chat/reply-rules.svelte.ts";
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import {
		REPLY_RULE_LIMIT,
		type ReplyRule,
	} from "#lib/model/messaging/reply-rules.ts";

	const owner = $derived(page.data.ourProfileId as number);
	const rules = $derived(replyRulesFor(owner));
	const id = $props.id();
	let pattern = $state("");
	let reply = $state("");
	let editing = $state<string | null>(null);
	let busy = $state(false);
	let error = $state(false);
	let message = $state("");
	let active = $state(true);
	function reset() {
		pattern = "";
		reply = "";
		editing = null;
		message = "";
	}
	onMount(() =>
		registerAccountCache({
			reset() {
				active = false;
				reset();
			},
		}),
	);
	const ready = $derived(active && preferencesLoaded() && owner > 0 && !busy);
	async function save(
		edit: (rules: readonly ReplyRule[]) => readonly ReplyRule[],
	) {
		if (!ready) return false;
		busy = true;
		message = "";
		error = false;
		try {
			if (!(await editReplyRules(owner, edit))) throw new Error();
			if (active) message = t("settings.app.replyRules.saved");
			return active;
		} catch {
			if (active) {
				error = true;
				message = t("settings.app.replyRules.invalid");
			}
			return false;
		} finally {
			busy = false;
		}
	}
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!pattern.trim() || !reply.trim()) return;
		const value = {
			id: editing ?? crypto.randomUUID(),
			pattern,
			reply,
			enabled: true,
		};
		if (
			await save((items) =>
				editing
					? items.map((rule) =>
							rule.id === editing
								? { ...value, enabled: rule.enabled }
								: rule,
						)
					: [...items, value],
			)
		) {
			pattern = "";
			reply = "";
			editing = null;
		}
	}
</script>

<details class="rounded-xl border border-border p-3" data-slot="reply-rules">
	<summary class="min-h-11 cursor-pointer content-center font-semibold"
		>{t("settings.app.replyRules.title")}</summary
	>
	<p class="text-sm text-muted-foreground">
		{t("settings.app.replyRules.description")}
	</p>
	<form class="mt-3 grid gap-2" onsubmit={submit}>
		<label for={id + "-pattern"}
			>{t("settings.app.replyRules.pattern")}</label
		>
		<input
			id={id + "-pattern"}
			bind:value={pattern}
			maxlength={100}
			disabled={!ready}
			class="min-h-11 rounded-md border border-border bg-background px-3"
		/>
		<label for={id + "-reply"}>{t("settings.app.replyRules.reply")}</label>
		<textarea
			id={id + "-reply"}
			bind:value={reply}
			maxlength={500}
			disabled={!ready}
			class="rounded-md border border-border bg-background p-2"
		></textarea>
		<Button
			type="submit"
			disabled={!ready ||
				!pattern.trim() ||
				!reply.trim() ||
				(!editing && rules.length >= REPLY_RULE_LIMIT)}
			>{editing
				? t("settings.app.replyRules.update")
				: t("settings.app.replyRules.add")}</Button
		>
		{#if editing}<Button variant="outline" onclick={reset}
				>{t("common.actions.cancel")}</Button
			>{/if}
	</form>
	<ul class="mt-3 grid gap-2">
		{#each rules as rule (rule.id)}
			<li class="grid gap-1 rounded-lg bg-muted p-2">
				<label class="flex items-center gap-2"
					><input
						type="checkbox"
						checked={rule.enabled}
						disabled={!ready}
						onchange={() =>
							void save((items) =>
								items.map((item) =>
									item.id === rule.id
										? { ...item, enabled: !item.enabled }
										: item,
								),
							)}
					/><span class="break-all">{rule.pattern}</span></label
				>
				<p class="text-sm break-words" translate="no">{rule.reply}</p>
				<div class="flex gap-2">
					<Button
						variant="outline"
						disabled={!ready}
						onclick={() => {
							editing = rule.id;
							pattern = rule.pattern;
							reply = rule.reply;
						}}>{t("settings.app.replyRules.edit")}</Button
					>
					<Button
						variant="outline"
						disabled={!ready}
						onclick={async () => {
							if (
								(await save((items) =>
									items.filter((item) => item.id !== rule.id),
								)) &&
								editing === rule.id
							)
								reset();
						}}>{t("common.actions.delete")}</Button
					>
				</div>
			</li>
		{/each}
	</ul>
	<p role={error ? "alert" : "status"} class="text-sm">{message}</p>
</details>
