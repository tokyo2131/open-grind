import type { Conversation } from "#lib/model/messaging/conversations.ts";

/** Incoming first-contact chats: last preview is from the other person. */
export function isInboxRequest(
	conversation: Conversation,
	ourProfileId: number,
): boolean {
	const { favorite, pinned, preview } = conversation.data;
	if (favorite || pinned) return false;
	const senderId = preview?.senderId;
	return typeof senderId === "number" && senderId !== ourProfileId;
}
