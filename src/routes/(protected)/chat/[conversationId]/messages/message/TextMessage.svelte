<script lang="ts">
	import type { TextMessage } from "#lib/model/messaging/messages.ts";
	import { messageTypography } from "./message-typography";
	import MessageBubble from "./MessageBubble.svelte";

	let { message }: { message: TextMessage["body"] } = $props();

	const typography = $derived(messageTypography(message.text));
</script>

<MessageBubble tone="sent">
	<span
		data-typography={typography}
		class={[
			"wrap-anywhere whitespace-pre-wrap",
			{
				"text-[1.0625rem] leading-[1.375]": typography === "body",
				"text-[2.75rem] leading-[1.15]": typography === "emoji",
			},
		]}
		translate="no">{message.text}</span
	>
</MessageBubble>
