import { blockUser } from "#lib/api/browse/blocks.ts";
import { sendTap } from "#lib/api/interest/taps.ts";
import { setConversationMuted } from "#lib/api/messaging/conversations.ts";
import type { ApiResponseMessage } from "#lib/model/messaging/messages.ts";
import { readAutomation, ruleMatchesText, writeAutomation } from "./rules.ts";

function messageText(message: ApiResponseMessage): string {
	if (message.type !== "Text") return "";
	const body = message.body as { text?: unknown };
	return typeof body.text === "string" ? body.text : "";
}

export async function applyIncomingAutomation({
	message,
	ourProfileId,
}: {
	message: ApiResponseMessage;
	ourProfileId: number;
}): Promise<void> {
	if (message.senderId === ourProfileId || message.unsent) return;
	const store = readAutomation();
	if (store.seenMessages.includes(message.messageId)) return;
	const text = messageText(message);
	const firstFromSender = !store.seenSenders.includes(message.senderId);
	const matched = store.rules.filter((rule) => {
		if (!rule.enabled) return false;
		const triggerHit =
			rule.triggers.includes("message_received") ||
			(firstFromSender && rule.triggers.includes("new_chat"));
		return triggerHit && ruleMatchesText(rule, text);
	});
	writeAutomation({
		...store,
		seenMessages: [...store.seenMessages, message.messageId].slice(-2000),
		seenSenders: firstFromSender
			? [...store.seenSenders, message.senderId].slice(-2000)
			: store.seenSenders,
	});
	for (const rule of matched) {
		if (rule.actions.includes("block")) {
			await blockUser({ profileId: message.senderId }).catch(() => {});
		}
		if (rule.actions.includes("mute")) {
			await setConversationMuted({
				conversationId: message.conversationId,
				muted: true,
			}).catch(() => {});
		}
		if (rule.actions.includes("send_tap")) {
			await sendTap({ recipientId: message.senderId, tapType: 0 }).catch(
				() => {},
			);
		}
	}
}
