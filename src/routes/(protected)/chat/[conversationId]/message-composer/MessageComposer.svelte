<script lang="ts">
	import { onNavigate } from "$app/navigation";
	import { onDestroy, tick, untrack } from "svelte";

	import { showErrorToast } from "#lib/api/error-toast.ts";
	import { getConversations } from "#lib/chat/conversations-context.svelte.ts";
	import { quickRepliesFor } from "#lib/chat/quick-replies.svelte.ts";
	import MessageTextInput from "#lib/components/shared/MessageTextInput.svelte";
	import { t } from "#lib/i18n/index.ts";
	import { draftFromMessage } from "#lib/model/messaging/messages.ts";
	import { dismissOnBackGesture } from "#lib/platform/back-gesture-event.svelte.ts";
	import { below } from "#lib/util/breakpoints.svelte.ts";
	import { bottomChrome } from "#lib/util/screen-chrome.svelte.ts";
	import type {
		ApiResponseMessage,
		MessageDraft,
	} from "#lib/model/messaging/messages.ts";
	import DeleteConversationsDialog from "../../DeleteConversationsDialog.svelte";
	import { getConversationState } from "../conversation-state.svelte";
	import ComposerAttachmentsTrigger from "./attachments/ComposerAttachmentsTrigger.svelte";
	import { createComposerCommandActions } from "./composer-command-actions.svelte";
	import { composerCommands } from "./composer-commands";
	import {
		type ComposerSheet,
		getComposerSheets,
	} from "./composer-sheets-state.svelte";
	import ComposerProfileConfirmation from "./ComposerProfileConfirmation.svelte";
	import ComposerQuickActions from "./ComposerQuickActions.svelte";
	import ComposerReplyPreview from "./ComposerReplyPreview.svelte";
	import ComposerSubmitButton from "./ComposerSubmitButton.svelte";
	import type {
		FailedTextDraft,
		FailedTextEditResult,
	} from "./failed-text-editor";
	import { setMessageComposerContext } from "./message-composer-context.svelte";
	import ReplyRuleSuggestion from "./ReplyRuleSuggestion.svelte";
	import ComposerSendMedia from "./send-media/ComposerSendMedia.svelte";
	import ComposerStickersTrigger from "./stickers/ComposerStickersTrigger.svelte";
	import ComposerVoiceMessage from "./voice-message/ComposerVoiceMessage.svelte";
	import {
		getVoiceRecordingKeeper,
		hasVoiceRecordingKeeper,
	} from "./voice-message/voice-recording-keeper.svelte";

	let {
		conversationId,
		onSend,
		disabled,
		replyTo,
		onCancelReply,
		leaving = false,
		height = $bindable(0),
	}: {
		conversationId: string;
		onSend: (drafts: MessageDraft[]) => void | Promise<void>;
		disabled: boolean;
		replyTo?: ApiResponseMessage | null;
		onCancelReply?: () => void;
		leaving?: boolean;
		height?: number;
	} = $props();

	const statusId = $props.id();
	const commandsId = statusId + "-commands";
	const conversations = getConversations();
	const { drafts } = conversations;
	const conversation = getConversationState();
	const sheets = getComposerSheets();
	const mobile = below("split");

	let textContent = $state(untrack(() => drafts.get(conversationId)));
	let form: HTMLFormElement | null = $state(null);
	let textInput: HTMLTextAreaElement | null = $state(null);
	let stickersTrigger: HTMLElement | null = $state(null);
	let attachmentsTrigger: HTMLElement | null = $state(null);
	let voiceMessage: ReturnType<typeof ComposerVoiceMessage> | undefined =
		$state();
	const keptRecording = hasVoiceRecordingKeeper()
		? getVoiceRecordingKeeper().recording
		: null;
	const recording = $derived(
		voiceMessage?.showing() ?? keptRecording?.showing ?? false,
	);
	const recordingFull = $derived(
		voiceMessage?.full() ?? keptRecording?.full ?? false,
	);
	const voiceUnderway = $derived(
		voiceMessage?.underway() ??
			(keptRecording !== null && keptRecording.phase !== "idle"),
	);
	let hasRecorded = $state(false);
	let submitting = false;
	let dismissedCommandDraft = $state<string | null>(null);
	let commandPanel = $state<HTMLDivElement | null>(null);
	const owner = $derived(conversation().ourProfileId);
	const quickReplies = $derived(quickRepliesFor(owner));
	let repliesOpen = $state(false);
	let repliesTrigger = $state<HTMLButtonElement | null>(null);
	const repliesId = statusId + "-replies";
	function insertReply(phrase: string) {
		if (
			disabled ||
			leaving ||
			voiceUnderway ||
			!quickReplies.includes(phrase)
		)
			return;
		takeTypedText(textContent ? textContent + " " + phrase : phrase);
		repliesOpen = false;
		void tick().then(() => textInput?.focus({ preventScroll: true }));
	}
	$effect(() => {
		if (
			disabled ||
			leaving ||
			voiceUnderway ||
			!quickReplies.length ||
			sheets.hasOpenSheet({ conversationId })
		)
			repliesOpen = false;
	});
	const commandActions = createComposerCommandActions({
		conversations,
		conversation,
		currentId: () => conversationId,
		canRun: () =>
			!disabled &&
			!leaving &&
			!submitting &&
			!voiceUnderway &&
			!sheets.hasOpenSheet({ conversationId }),
		leaving: () => leaving,
		rewriteDraft: (text) => {
			takeTypedText(text);
			drafts.save({ conversationId, text });
			void tick().then(remeasureBeforeResizeObserverCatchesUp);
		},
		focusInput: () => textInput?.focus({ preventScroll: true }),
		openSheet: (sheet) =>
			sheets.setOpen({ conversationId, sheet, open: true }),
	});
	const availableCommands = $derived(
		disabled ||
			leaving ||
			voiceUnderway ||
			commandActions.busy ||
			sheets.hasOpenSheet({ conversationId }) ||
			dismissedCommandDraft === textContent
			? []
			: composerCommands(textContent),
	);

	export function lockHintShowing(): boolean {
		return voiceMessage?.lockHintShowing() ?? false;
	}

	// Recovery is an edit, never a retry; the prior delivery may be ambiguous.
	export function editFailedText({
		conversationId: sourceId,
		text,
		replyToMessageId,
	}: FailedTextDraft): FailedTextEditResult {
		if (
			conversationId !== sourceId ||
			disabled ||
			leaving ||
			submitting ||
			voiceUnderway ||
			sheets.hasOpenSheet({ conversationId }) ||
			text.trim() === ""
		)
			return "unavailable";
		if (textContent !== "" || drafts.replyTo(conversationId) !== null)
			return "occupied";

		textContent = text;
		drafts.save({ conversationId, text });
		if (replyToMessageId !== undefined)
			drafts.setReplyTo({ conversationId, messageId: replyToMessageId });
		textInput?.focus();
		void tick().then(remeasureBeforeResizeObserverCatchesUp);
		return "restored";
	}

	async function onSubmit() {
		const text = textContent.trim();
		if (text === "" || submitting || commandActions.busy) return;
		if (commandActions.consume(textContent)) return;
		submitting = true;
		try {
			await onSend([draftFromMessage({ type: "Text", body: { text } })]);
			textContent = "";
			drafts.discard(conversationId);
		} catch (error) {
			console.error(error);
			showErrorToast({
				label: t("chat.composer.errors.sendFailed"),
				error,
			});
		} finally {
			submitting = false;
		}
	}

	function remeasureBeforeResizeObserverCatchesUp() {
		if (form) height = form.clientHeight;
	}

	$effect(() => {
		const openedConversationId = conversationId;
		untrack(() => {
			dismissedCommandDraft = null;
			commandActions.clearNotice();
			const stored = drafts.open(openedConversationId);
			if (textContent === stored) return;
			textContent = stored;
			void tick().then(remeasureBeforeResizeObserverCatchesUp);
		});
		return () =>
			drafts.save({
				conversationId: openedConversationId,
				text: textContent,
			});
	});

	$effect(() => {
		drafts.autosave({ conversationId, text: textContent });
	});

	onNavigate(({ to }) => {
		if (to?.params?.conversationId !== conversationId)
			drafts.save({ conversationId, text: textContent });
	});

	// Arming a reply should hand the user straight back to the composer, which
	// on touch is also what raises the keyboard.
	$effect(() => {
		if (!replyTo || !textInput) return;
		if (
			untrack(
				() => voiceUnderway || sheets.hasOpenSheet({ conversationId }),
			)
		)
			return;
		textInput.focus();
	});

	dismissOnBackGesture({
		active: () => !voiceUnderway && !!replyTo,
		dismiss: () => onCancelReply?.(),
		layer: "screen",
	});

	const fadedWhileRecording = $derived([
		"transition-opacity duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]",
		{ "pointer-events-none opacity-0": recording },
	]);

	$effect.pre(() => {
		if (recording) hasRecorded = true;
	});

	function takeTypedText(text: string) {
		if (recording) return;
		if (textContent !== text) {
			dismissedCommandDraft = null;
			commandActions.clearNotice();
		}
		textContent = text;
	}

	function dismissCommands() {
		dismissedCommandDraft = textContent;
		textInput?.focus({ preventScroll: true });
	}

	function focusTrigger({ sheet }: { sheet: ComposerSheet }) {
		const trigger =
			sheet === "attachments" && attachmentsTrigger?.isConnected
				? attachmentsTrigger
				: stickersTrigger;
		trigger?.focus();
	}

	const composerContext = () => ({
		conversationId,
		disabled,
		recording,
		sendMessages: onSend,
	});
	setMessageComposerContext(composerContext);
	onDestroy(
		sheets.bind({
			conversationState: getConversationState(),
			context: composerContext,
			focusTrigger,
		}),
	);
</script>

<form
	bind:this={form}
	data-slot="message-composer"
	class="absolute bottom-0 z-20 flex min-h-11 w-full min-w-0 shrink-0 flex-col gap-1 px-2 pb-2"
	bind:clientHeight={height}
	{@attach mobile.current && bottomChrome}
	oninput={remeasureBeforeResizeObserverCatchesUp}
	onsubmit={(event) => {
		event.preventDefault();
		onSubmit().catch((error) => console.error(error));
	}}
>
	{#if replyTo}
		<ComposerReplyPreview message={replyTo} onCancel={onCancelReply} />
	{/if}
	<div
		id={statusId}
		role="status"
		data-slot="message-composer-status"
		class="sr-only"
	>
		{#if recording && !recordingFull}
			{t("chat.composer.voiceMessage.a11y.recording")}
		{:else if hasRecorded}
			{t("chat.composer.voiceMessage.a11y.stopped")}
		{/if}
	</div>
	<div
		role="status"
		aria-atomic="true"
		class={{
			"px-2 text-sm": commandActions.notice,
			"sr-only": !commandActions.notice,
		}}
	>
		{commandActions.notice}
	</div>
	{#if quickReplies.length && !disabled && !leaving && !voiceUnderway}
		<div class="grid gap-1">
			<button
				bind:this={repliesTrigger}
				type="button"
				class="min-h-8 justify-self-start rounded-lg px-2 text-sm text-primary focus-visible:ring-2"
				aria-expanded={repliesOpen}
				aria-controls={repliesOpen ? repliesId : undefined}
				onclick={() => (repliesOpen = !repliesOpen)}
				>{t("chat.quickReplies.title")}</button
			>
			{#if repliesOpen}
				<div
					id={repliesId}
					role="group"
					aria-label={t("chat.quickReplies.title")}
					data-slot="composer-quick-replies"
					class="grid max-h-44 gap-1 overflow-y-auto rounded-xl border border-border bg-popover p-1"
				>
					{#each quickReplies as phrase (phrase)}
						<button
							type="button"
							class="min-h-11 rounded-md px-3 text-start text-sm break-words hover:bg-secondary focus-visible:ring-2"
							aria-label={t("chat.quickReplies.insert", {
								phrase,
							})}
							onclick={() => insertReply(phrase)}
							onkeydown={(event) => {
								if (event.key === "Escape") {
									event.preventDefault();
									event.stopPropagation();
									repliesOpen = false;
									repliesTrigger?.focus();
								}
							}}
							translate="no">{phrase}</button
						>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
	{#if !disabled && !leaving && !voiceUnderway && !textContent && !commandActions.busy && !sheets.hasOpenSheet( { conversationId }, )}
		<ReplyRuleSuggestion
			{owner}
			newest={conversation().messages?.[0]}
			oninsert={(reply) => {
				if (
					textContent ||
					submitting ||
					voiceUnderway ||
					disabled ||
					leaving ||
					commandActions.busy
				)
					return;
				takeTypedText(reply);
				void tick().then(() =>
					textInput?.focus({ preventScroll: true }),
				);
			}}
		/>
	{/if}
	{#if availableCommands.length}
		<ComposerQuickActions
			id={commandsId}
			actions={availableCommands}
			onSelect={(command) =>
				commandActions.chooseCommand(textContent, command)}
			onDismiss={dismissCommands}
			bind:ref={commandPanel}
		/>
	{/if}
	<div
		data-slot="message-composer-field"
		class={[
			"relative h-full w-full rounded-composer bg-popover bg-linear-to-r",
			{
				"from-input/50 to-input/50": !disabled,
				"from-input/25 to-input/25": disabled,
			},
		]}
	>
		<div class={fadedWhileRecording} inert={recording}>
			<ComposerStickersTrigger
				bind:ref={stickersTrigger}
				onClick={() =>
					sheets.setOpen({
						conversationId,
						sheet: "stickers",
						open: true,
					})}
			/>
		</div>
		<div class={fadedWhileRecording}>
			<MessageTextInput
				placeholder={t("common.chat.writeMessage")}
				padding="pr-[calc(--spacing(5)+var(--icon-unit)*5)] pl-[calc(--spacing(4.5)+var(--icon-unit)*5.5)] placeholder-shown:pr-[calc(--spacing(7)+var(--icon-unit)*10.5)]"
				filled={false}
				tabindex={recording ? -1 : undefined}
				aria-disabled={recording ? true : undefined}
				aria-describedby={recording ? statusId : undefined}
				aria-controls={availableCommands.length
					? commandsId
					: undefined}
				onkeydown={(event) => {
					if (
						event.key !== "ArrowDown" ||
						!availableCommands.length ||
						event.defaultPrevented ||
						event.isComposing ||
						event.altKey ||
						event.ctrlKey ||
						event.metaKey ||
						event.shiftKey
					)
						return;
					event.preventDefault();
					commandPanel?.querySelector("button")?.focus();
				}}
				{disabled}
				bind:value={() => textContent, takeTypedText}
				bind:ref={textInput}
				onbeforeinput={(event: InputEvent) => {
					if (recording) event.preventDefault();
				}}
				onEscape={voiceUnderway
					? () => voiceMessage?.dismiss()
					: availableCommands.length
						? dismissCommands
						: onCancelReply}
			/>
		</div>
		<div class={fadedWhileRecording} inert={recording}>
			{#if textContent === ""}
				<ComposerAttachmentsTrigger
					bind:ref={attachmentsTrigger}
					onClick={() =>
						sheets.setOpen({
							conversationId,
							sheet: "attachments",
							open: true,
						})}
				/>
			{/if}
		</div>
		<ComposerVoiceMessage
			bind:this={voiceMessage}
			offered={textContent === ""}
			{leaving}
		>
			{#snippet otherwise()}
				<ComposerSubmitButton />
			{/snippet}
		</ComposerVoiceMessage>
	</div>
	{#key conversationId}
		<ComposerSendMedia />
	{/key}
</form>

{#if commandActions.confirmation?.action === "clear"}
	<DeleteConversationsDialog
		bind:open={() => commandActions.open, commandActions.setOpen}
		count={1}
		onConfirm={() => void commandActions.confirmCommand()}
	/>
{:else if commandActions.confirmation}
	<ComposerProfileConfirmation
		bind:open={() => commandActions.open, commandActions.setOpen}
		action={commandActions.confirmation.action}
		profileId={commandActions.confirmation.profileId}
		onConfirm={() => void commandActions.confirmCommand()}
	/>
{/if}
