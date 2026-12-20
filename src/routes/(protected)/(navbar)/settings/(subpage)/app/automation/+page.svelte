<script lang="ts">
	import {
		type AutomationRule,
		readAutomation,
		removeAutomationRule,
		upsertAutomationRule,
	} from "#lib/automation/rules.ts";
	import Button from "#lib/components/ui/button/button.svelte";
	import { t } from "#lib/i18n/index.ts";

	let store = $state(readAutomation());
	let name = $state("");
	let keywords = $state("");
	let action = $state<AutomationRule["actions"][number]>("block");

	function refresh() {
		store = readAutomation();
	}

	function add() {
		const trimmed = name.trim();
		if (!trimmed) return;
		upsertAutomationRule({
			enabled: true,
			name: trimmed,
			triggers: ["message_received", "new_chat"],
			keywords,
			actions: [action],
		});
		name = "";
		keywords = "";
		refresh();
	}
</script>

<p class="px-1 text-sm text-muted-foreground">
	{t("settings.app.automation.summary")}
</p>
<form
	class="flex flex-col gap-2 px-1"
	onsubmit={(event) => {
		event.preventDefault();
		add();
	}}
>
	<input
		class="rounded-md border bg-background px-2 py-1 text-sm"
		placeholder={t("settings.app.automation.name")}
		bind:value={name}
	/>
	<input
		class="rounded-md border bg-background px-2 py-1 text-sm"
		placeholder={t("settings.app.automation.keywords")}
		bind:value={keywords}
	/>
	<select
		class="rounded-md border bg-background px-2 py-1 text-sm"
		bind:value={action}
		aria-label={t("settings.app.automation.action")}
	>
		<option value="block">{t("settings.app.automation.block")}</option>
		<option value="mute">{t("settings.app.automation.mute")}</option>
		<option value="send_tap">{t("settings.app.automation.tap")}</option>
	</select>
	<Button type="submit">{t("settings.app.automation.add")}</Button>
</form>
<ul class="px-1">
	{#each store.rules as rule (rule.id)}
		<li class="flex items-center justify-between gap-2 py-1 text-sm">
			<span
				>{rule.name} · {rule.keywords ||
					t("settings.app.automation.any")}</span
			>
			<button
				type="button"
				class="text-xs text-muted-foreground"
				onclick={() => {
					removeAutomationRule(rule.id);
					refresh();
				}}
			>
				{t("settings.app.automation.remove")}
			</button>
		</li>
	{:else}
		<li class="text-sm text-muted-foreground">
			{t("settings.app.automation.empty")}
		</li>
	{/each}
</ul>
