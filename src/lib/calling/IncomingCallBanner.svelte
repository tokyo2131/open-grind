<script lang="ts">
	import { onDestroy } from "svelte";

	import { t } from "#lib/i18n/index.ts";
	import { clearIncomingCall, incomingCall } from "./incoming-call.svelte.ts";
	import {
		endNativeCall,
		reportNativeIncomingCall,
		takeNativeCallAction,
	} from "./native-call.ts";

	let answering = $state(false);
	const call = $derived(incomingCall());

	$effect(() => {
		const next = call;
		if (!next) return;
		void reportNativeIncomingCall(next);
		const timer = setInterval(() => {
			void takeNativeCallAction().then((action) => {
				if (action === "answer") answer();
				if (action === "end" || action === "reset") decline();
			});
		}, 250);
		return () => clearInterval(timer);
	});

	function answer() {
		answering = true;
		clearIncomingCall();
	}

	function decline() {
		const id = call?.id;
		clearIncomingCall();
		void endNativeCall(id);
	}

	onDestroy(() => {
		if (call) void endNativeCall(call.id);
	});
</script>

{#if call}
	<div
		class="fixed inset-x-4 top-[calc(var(--safe-area-top)+0.75rem)] z-50 rounded-2xl bg-popover p-4 text-popover-foreground shadow-xl"
		role="alertdialog"
		aria-labelledby="incoming-call-title"
	>
		<p id="incoming-call-title" class="font-medium">
			{t("chat.conversation.calls.incoming")}
		</p>
		<p class="text-sm text-muted-foreground">{call.handle}</p>
		<div class="mt-3 flex gap-2">
			<button
				type="button"
				class="min-h-11 flex-1 rounded-lg bg-primary px-3 text-primary-foreground"
				onclick={answer}
				disabled={answering}
			>
				{t("chat.conversation.calls.answer")}
			</button>
			<button
				type="button"
				class="min-h-11 flex-1 rounded-lg border px-3"
				onclick={decline}
			>
				{t("chat.conversation.calls.decline")}
			</button>
		</div>
	</div>
{/if}
