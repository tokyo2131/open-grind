<script lang="ts">
	import { tick } from "svelte";

	import { ProfileOutOfReachError } from "#lib/api/api-error.ts";
	import { promptCopyError } from "#lib/api/error-copy.ts";
	import { showErrorToast } from "#lib/api/error-toast.ts";
	import { tieredFeature } from "#lib/api/error-urn.ts";
	import {
		deleteMessageForMe,
		unsendMessage,
	} from "#lib/api/messaging/messages.ts";
	import ReportSheet from "#lib/components/report/ReportSheet.svelte";
	import {
		offerEntitlementBypass,
		reportRefusedDespiteBypass,
	} from "#lib/entitlements/bypass.svelte.ts";
	import { t } from "#lib/i18n/index.ts";
	import { focusIsLost } from "#lib/platform/reveal-keyboard-focus.ts";
	import { RovingFocusState } from "#lib/util/roving-focus-state.svelte.ts";
	import {
		type ConversationState,
		getConversationState,
		type OptimisticMessage,
	} from "../conversation-state.svelte";
	import { getFailedTextEditor } from "../message-composer/failed-text-editor";
	import { processMessages } from "../messages";
	import { jumpToMessage, setMessageJump } from "./jump-to-message";
	import { setMediaRenewal } from "./message/media-renewal";
	import Message from "./message/Message.svelte";

	let { seenMessageIds }: { seenMessageIds: Set<string> } = $props();

	const MESSAGE_CELL =
		'a[href], button, [role="slider"]:not([aria-disabled="true"])';

	let reportOpen = $state(false);
	let reportProfileId = $state<number | null>(null);
	let reportReturn: {
		conversationId: string;
		messageId: string;
		opener: HTMLElement | null;
	} | null = null;
	let reportGeneration = 0;

	const conversationState = $derived(getConversationState()());
	const editFailedText = getFailedTextEditor();
	setMediaRenewal(() => conversationState.dynamicRefresh.renewMedia());

	let listElement: HTMLElement | null = $state(null);
	setMessageJump((messageId, options) =>
		jumpToMessage({
			messageId,
			root: listElement ?? document,
			source: conversationState,
			...options,
		}),
	);

	const chronological = $derived(conversationState.messages.toReversed());
	const messageIds = $derived(
		chronological.map((message) => message.messageId),
	);

	function messageCells(article: HTMLElement): HTMLElement[] {
		return [...article.querySelectorAll<HTMLElement>(MESSAGE_CELL)].filter(
			(cell) => cell.getClientRects().length > 0,
		);
	}

	const roving = new RovingFocusState({
		keys: () => messageIds,
		orientation: "vertical",
		cells: messageCells,
		primaryCell: (cells) =>
			cells.find((cell) => cell.dataset.slot === "message-actions") ??
			cells[0]!,
		cellOnRowChange: "primary",
		followScroll: "last-visible",
		consumeAtEdge: ["left", "right"],
	});

	$effect(() => {
		roving.activeKey ??= messageIds.at(-1) ?? null;
	});

	async function focusMessageAt(index: number) {
		await tick();
		if (!focusIsLost() || messageIds.length === 0) return;
		void roving.focus({
			key: messageIds[Math.min(index, messageIds.length - 1)],
		});
	}

	// The report is a separate modal, opened after the native menu disappears.
	// Its implicit focus target can therefore be body or a removed menu item.
	// Keep the original keyboard opener across the entire modal handoff.
	function restoreReportFocus(event: Event) {
		const returning = reportReturn;
		reportReturn = null;
		if (returning === null) return;
		event.preventDefault();
		const generation = reportGeneration;
		void tick().then(() => {
			requestAnimationFrame(() => {
				if (
					reportOpen ||
					generation !== reportGeneration ||
					conversationState.conversationId !==
						returning.conversationId
				)
					return;
				const opener = returning.opener;
				if (opener?.isConnected && !opener.closest("[inert]")) {
					opener.focus({ preventScroll: true });
					if (document.activeElement === opener) return;
				}
				void roving.focus({
					key: returning.messageId,
					preventScroll: true,
				});
			});
		});
	}

	const layoutByMessageId = $derived(
		new Map(
			processMessages({
				messages: conversationState.messages,
				ourProfileId: conversationState.ourProfileId,
			}).map((layout) => [layout.messageId, layout] as const),
		),
	);

	async function unsend({
		state,
		messageId,
	}: {
		state: ConversationState;
		messageId: string;
	}) {
		const { revert } = state.markMessageAsUnsent(messageId);
		try {
			await unsendMessage({
				conversationId: state.conversationId,
				messageId,
			});
		} catch (error) {
			revert();
			throw error;
		}
	}

	async function requestUnsend(messageId: string) {
		const state = conversationState;
		try {
			await unsend({ state, messageId });
		} catch (error) {
			console.error(error);
			if (tieredFeature(error) === "UnsentMessage") {
				const lease = await offerEntitlementBypass({
					reason: "chat.conversation.bypassReason.unsend",
				});
				if (lease === null) return;
				await unsend({ state, messageId })
					.catch(reportRefusedDespiteBypass)
					.finally(lease.release);
				return;
			}
			showErrorToast({
				label: t("chat.messages.errors.unsendFailed"),
				error,
			});
		}
	}

	function failedTextAction(message: OptimisticMessage) {
		if (
			editFailedText === undefined ||
			message.senderId !== conversationState.ourProfileId ||
			message.status !== "error" ||
			message.unsent ||
			message.type !== "Text"
		)
			return undefined;
		return () => {
			if (
				message.status !== "error" ||
				message.unsent ||
				message.type !== "Text"
			)
				return "unavailable";
			const replyToMessageId = message.replyToMessage?.messageId;
			const reply = conversationState.messages.find(
				(item) =>
					item.messageId === replyToMessageId &&
					item.status === "sent" &&
					!item.unsent,
			);
			return editFailedText({
				conversationId: message.conversationId,
				text: message.body.text,
				replyToMessageId: reply?.messageId,
			});
		};
	}

	async function deleteForMe({
		message,
		fromKeyboard,
	}: {
		message: OptimisticMessage;
		fromKeyboard: boolean;
	}) {
		const state = conversationState;
		const index = messageIds.indexOf(message.messageId);
		const { revert } = state.remove(message.messageId);
		if (fromKeyboard) void focusMessageAt(index);
		if (message.status === "error") return;
		try {
			await deleteMessageForMe({
				conversationId: state.conversationId,
				messageId: message.messageId,
			});
		} catch (error) {
			console.error(error);
			showErrorToast({
				label: t("chat.messages.errors.deleteFailed"),
				error,
			});
			revert();
		}
	}
</script>

<div
	bind:this={listElement}
	class="flex flex-col gap-1 empty:hidden"
	{@attach roving.container}
>
	{#each chronological as message (message.messageId)}
		{@const isOut = message.senderId === conversationState.ourProfileId}
		{@const delivered = message.status === "sent"}
		{@const layout = layoutByMessageId.get(message.messageId)}
		{@const indexInStack = layout?.indexInStack ?? 0}
		{@const stackLength = layout?.stackLength ?? 1}
		{@const dayStart = layout?.dayStart}
		{@const isRead =
			isOut &&
			message.messageId === conversationState.messages[0]?.messageId
				? conversationState.lastReadTimestamp === message.timestamp
				: null}
		<Message
			{message}
			senderName={conversationState.profile?.name ?? null}
			rovingItem={roving.item(message.messageId)}
			{isOut}
			{indexInStack}
			{stackLength}
			{dayStart}
			status={message.status}
			sendFailurePhase={message.sendFailurePhase}
			outOfReach={message.sendError instanceof ProfileOutOfReachError}
			onEditFailedText={failedTextAction(message)}
			{isRead}
			onVisible={!isOut
				? () => {
						seenMessageIds.add(message.messageId);
						conversationState.reportRead(message);
					}
				: undefined}
			onDelete={message.status === "pending"
				? undefined
				: ({ fromKeyboard }) => deleteForMe({ message, fromKeyboard })}
			onRetry={conversationState.resendable(message.messageId)}
			onReply={delivered && !message.unsent
				? () => conversationState.setReplyTo(message)
				: undefined}
			onReport={!isOut && conversationState.profile
				? ({ fromKeyboard, opener }) => {
						reportGeneration++;
						reportProfileId =
							conversationState.profile?.profileId ?? null;
						reportReturn =
							fromKeyboard && reportProfileId !== null
								? {
										conversationId:
											conversationState.conversationId,
										messageId: message.messageId,
										opener,
									}
								: null;
						reportOpen = reportProfileId !== null;
					}
				: undefined}
			onReact={async (reactionType: number) => {
				try {
					await conversationState.reactTo({
						messageId: message.messageId,
						reactionType,
					});
				} catch (error) {
					console.error(error);
					showErrorToast({
						label: t("chat.messages.errors.reactFailed"),
						error,
					});
				}
			}}
			onUnsend={isOut && delivered && !message.unsent
				? () => void requestUnsend(message.messageId)
				: undefined}
			onCopyError={message.status === "error"
				? () => void promptCopyError(message.sendError).catch(() => {})
				: undefined}
		/>
	{/each}
</div>

{#if reportProfileId !== null}
	<ReportSheet
		bind:open={reportOpen}
		target={{ kind: "message", profileId: reportProfileId }}
		onCloseAutoFocus={restoreReportFocus}
	/>
{/if}
