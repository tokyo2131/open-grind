import type { Conversation } from "#lib/model/messaging/conversations.ts";

/** Incoming first-contact chats: last preview is from the other person, and we have not replied. */
export function isInboxRequest(
	conversation: Conversation,
	ourProfileId: number,
	replied = false,
): boolean {
	const { favorite, pinned, preview } = conversation.data;
	if (favorite || pinned || replied) return false;
	const senderId = preview?.senderId;
	return typeof senderId === "number" && senderId !== ourProfileId;
}
