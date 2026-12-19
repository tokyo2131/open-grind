<script lang="ts">
	import { replyRulesFor } from "#lib/chat/reply-rules.svelte.ts";
	import { t } from "#lib/i18n/index.ts";
	import { suggestedReply } from "#lib/model/messaging/reply-rules.ts";

	let {
		owner,
		newest,
		oninsert,
	}: {
		owner: number;
		newest: Parameters<typeof suggestedReply>[1];
		oninsert: (reply: string) => void;
	} = $props();
	const suggestion = $derived(
		suggestedReply(replyRulesFor(owner), newest, owner),
	);
</script>

{#if suggestion}
	<button
		type="button"
		class="min-h-11 rounded-md border border-border px-3 text-left text-sm"
		onclick={() => {
			if (suggestion) oninsert(suggestion.reply);
		}}
	>
		{t("chat.replyRuleSuggestion")}
		<span class="break-words" translate="no">{suggestion.reply}</span>
	</button>
{/if}
