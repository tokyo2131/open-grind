<script lang="ts">
	import { conversationIdFor } from "#lib/chat/conversation-id.ts";
	import Button from "#lib/components/ui/button/button.svelte";
	import { t } from "#lib/i18n/index.ts";

	let {
		profileId,
		ourProfileId,
		inline = false,
	}: { profileId: number; ourProfileId: number; inline?: boolean } = $props();

	const conversationId = $derived(
		conversationIdFor({ profileId, ourProfileId }),
	);
</script>

<Button
	variant={inline ? "default" : "outline"}
	size="lg"
	class={[
		"min-h-11 min-w-0 flex-1",
		{ "justify-start bg-input/20!": !inline },
	]}
	href="/chat/{conversationId}"
>
	{#if inline}{t("profile.bottomNav.messageAction")}{:else}
		<span class="truncate font-normal text-muted-foreground"
			>{t("common.chat.writeMessage")}</span
		>
	{/if}
</Button>
