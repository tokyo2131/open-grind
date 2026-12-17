import { render } from "@testing-library/svelte";
import type { ComponentProps } from "svelte";

import { apiResponseMessageSchema } from "#lib/model/messaging/messages.ts";
import Message from "./Message.svelte";

const MESSAGE_ROW = '[data-slot="message"] [role="article"]';
const SENT_AT = new Date(2026, 9, 5, 9, 5);

type MessageActions = Pick<
	ComponentProps<typeof Message>,
	"onDelete" | "onReact" | "onReply" | "onReport" | "onCopyError"
>;

export function renderMessage({
	type,
	body,
	replyToMessage,
	isRead = null,
	status,
	isOut = false,
	actions = {},
}: {
	type: string;
	body: Record<string, unknown>;
	replyToMessage?: { type: string; body: Record<string, unknown> };
	isRead?: boolean | null;
	status?: "sent" | "pending" | "error";
	isOut?: boolean;
	actions?: MessageActions;
}) {
	const { container } = render(Message, {
		props: {
			message: apiResponseMessageSchema.parse({
				messageId: "m1",
				conversationId: "100001:100002",
				senderId: isOut ? 100001 : 100002,
				timestamp: SENT_AT.getTime(),
				type,
				body,
				replyToMessage: replyToMessage && {
					messageId: "m0",
					senderId: 100001,
					...replyToMessage,
				},
			}),
			isOut,
			isRead,
			indexInStack: 0,
			stackLength: 1,
			status,
			...actions,
		},
	});
	const row = container.querySelector<HTMLElement>(MESSAGE_ROW);
	if (row === null) throw new Error("Missing message row");
	return row;
}

export function renderTextMessage(actions?: MessageActions) {
	return renderMessage({
		type: "Text",
		body: { text: "hello there" },
		actions,
	});
}
