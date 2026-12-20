<script lang="ts">
	import { toast } from "svelte-sonner";
	import type { Snippet } from "svelte";

	import { t } from "#lib/i18n/index.ts";
	import {
		previewFromMessage,
		quoteIsUserText,
		quoteLabel,
	} from "#lib/model/messaging/message-preview.ts";
	import type { QuotedMessage } from "#lib/model/messaging/messages.ts";
	import { getMessageJump } from "../jump-to-message";
	import { getMessageContext, getMessageMetaContext } from "./context";

	let { quoted, children }: { quoted?: QuotedMessage; children?: Snippet } =
		$props();

	const { isOut } = $derived(getMessageContext()());

	const { clone } = $derived(getMessageMetaContext()());

	const preview = $derived(quoted ? previewFromMessage(quoted) : null);
	const label = $derived(preview ? quoteLabel(preview) : null);
	const userText = $derived(preview ? quoteIsUserText(preview) : false);

	const jump = getMessageJump();
	const canJump = $derived(!!jump && !clone && !!quoted?.messageId);

	async function goToQuoted() {
		if (!jump || !quoted?.messageId) return;
		const found = await jump(quoted.messageId);
		if (!found) toast.error(t("chat.messages.quote.errors.notFound"));
	}
</script>

<div
	data-slot="message-quote"
	class={[
		"mb-1 flex w-fit max-w-100 items-end",
		{ "flex-row-reverse": isOut },
	]}
>
	<div
		class={[
			"h-4 w-5 flex-none border-t-2 border-muted-foreground/50",
			{
				"rounded-ss-quote-connector border-s-2": !isOut,
				"rounded-se-quote-connector border-e-2": isOut,
			},
		]}
	></div>
	<div
		inert={clone}
		class={[
			"mx-1 min-w-0 rounded-xl bg-muted text-sm text-muted-foreground",
			{ "p-2": !!children, "px-3 py-1.5": !children },
		]}
	>
		{#if label}
			<span class="sr-only select-none"
				>{t("chat.message.a11y.inReplyTo")}</span
			>
			{#if canJump}<button
					type="button"
					data-slot="message-quote-jump"
					class="line-clamp-1 block max-w-full cursor-pointer rounded-md text-start -outline-offset-2"
					aria-label={t("chat.messages.quote.a11y.jump", { label })}
					onclick={goToQuoted}
					><span translate={userText ? "no" : undefined}>{label}</span
					></button
				>{:else}<span
					class="line-clamp-1"
					translate={userText ? "no" : undefined}>{label}</span
				>{/if}
		{/if}
		{@render children?.()}
	</div>
</div>
